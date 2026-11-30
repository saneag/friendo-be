#!/usr/bin/env python3
"""Start Friendo on host ports 5000/5001 (the Cloudflare tunnel points at 5000)."""
import argparse
import json
import os
from pathlib import Path
import pwd
import re
import socket
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
TUNNEL_UNIT = 'friendo-tunnel.service'


def git_command(repository):
    command = ['git', '-C', str(repository)]
    owner = repository.stat().st_uid
    if os.geteuid() == 0 and owner != 0:
        command = ['runuser', '-u', pwd.getpwuid(owner).pw_name, '--', *command]
    return command


def short_commit(repository):
    try:
        return subprocess.check_output(
            [*git_command(repository), 'rev-parse', '--short', 'HEAD'], text=True).strip() or 'unknown'
    except (OSError, subprocess.CalledProcessError):
        return 'unknown'


def pull_sources():
    repositories = [ROOT, ROOT.parent / 'friendo-fe']
    commands = []
    for repository in repositories:
        command = git_command(repository)
        commands.append(command)
    for command in commands:
        git_env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0'}
        subprocess.run([*command, 'fetch', '--prune', 'origin'], check=True, env=git_env)
        subprocess.run([*command, 'checkout', '--force', '-B', 'main', 'origin/main'], check=True, env=git_env)
        subprocess.run([*command, 'reset', '--hard', 'origin/main'], check=True, env=git_env)


def require_pair(start, reserved=()):
    """Use exactly start/start+1 and fail loudly when either port is taken."""
    ports = (start, start + 1)
    busy = [port for port in ports if port in reserved]
    sockets = []
    try:
        for port in ports:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sockets.append(sock)
            try:
                sock.bind(('127.0.0.1', port))
            except OSError:
                if port not in busy:
                    busy.append(port)
    finally:
        for sock in sockets:
            sock.close()
    if busy:
        raise RuntimeError(
            f'Port(s) {", ".join(map(str, sorted(busy)))} already in use; Friendo needs '
            f'{ports[0]}/{ports[1]}. Free them and run the launcher again.')
    return ports


def docker_reserved_ports():
    # Docker can reserve ports through NAT even when no socket listener is visible.
    ids = subprocess.check_output(['docker', 'ps', '-q'], text=True).split()
    if not ids:
        return set()
    containers = json.loads(subprocess.check_output(['docker', 'inspect', *ids], text=True))
    return {int(binding['HostPort']) for container in containers
            for bindings in (container.get('NetworkSettings', {}).get('Ports') or {}).values()
            for binding in (bindings or []) if binding.get('HostPort')}


def wait_tunnel_url(timeout=30):
    deadline = time.monotonic() + timeout
    try:
        # Read only this service invocation, never URLs from earlier launches.
        invocation = subprocess.check_output([
            'systemctl', 'show', TUNNEL_UNIT, '--property=InvocationID', '--value',
        ], text=True, timeout=3).strip()
        if not re.fullmatch(r'[0-9a-f]{32}', invocation):
            return None
        while time.monotonic() < deadline:
            logs = subprocess.check_output([
                'journalctl', '-b', '--no-pager', '-o', 'cat',
                '_SYSTEMD_INVOCATION_ID=' + invocation,
            ], text=True, timeout=max(0.1, min(3, deadline - time.monotonic())))
            urls = re.findall(r'https://[a-z0-9-]+\.trycloudflare\.com\b', logs)
            if urls:
                return urls[-1]
            time.sleep(max(0, min(1, deadline - time.monotonic())))
    except (OSError, subprocess.SubprocessError):
        return None
    return None


def start_tunnel(frontend):
    cloudflared = shutil.which('cloudflared')
    if not cloudflared:
        print('App is running; install cloudflared to enable the public tunnel.', file=sys.stderr)
        return
    # A separate systemd unit survives logout and the end of the boot launcher.
    # Restart only our own tunnel, leaving other Cloudflare services untouched.
    subprocess.run(['systemctl', 'stop', TUNNEL_UNIT], check=False,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        subprocess.run([
            'systemd-run', '--unit=' + TUNNEL_UNIT, '--collect',
            '--property=Restart=on-failure', '--property=RestartSec=5',
            '--', cloudflared, 'tunnel', '--url', f'http://127.0.0.1:{frontend}',
        ], check=True)
    except subprocess.CalledProcessError:
        print('App is running, but its Cloudflare tunnel could not start. Check systemd logs.', file=sys.stderr)
        return
    print('Public tunnel started in the background. Its temporary URL may change after restart.')
    print('Waiting up to 30 seconds for the public URL...', flush=True)
    url = wait_tunnel_url()
    if url:
        print(f'Public website: {url}', flush=True)
        return
    print('The public URL is not available yet. Check the tunnel logs for connection errors.', file=sys.stderr)
    print('Find the public URL: sudo journalctl -u friendo-tunnel -b --no-pager -o cat | '
          "grep -oE 'https://[a-z0-9-]+\\.trycloudflare\\.com' | tail -1")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', type=int, nargs='?', default=5000,
                        help='frontend port; the backend uses the next one (default: 5000)')
    args = parser.parse_args()
    if not 1 <= args.base <= 65534:
        parser.error('base must be between 1 and 65534')
    if not (ROOT / '.env').is_file():
        raise RuntimeError('Configure the backend .env before starting Friendo')
    os.chdir(ROOT)
    pull_sources()
    # Validate and build before stopping the current application.
    subprocess.run(['docker', 'compose', 'config', '--quiet'], check=True)
    backend_commit = short_commit(ROOT)
    build_env = {
        **os.environ,
        'GIT_COMMIT': backend_commit,
        'BACKEND_GIT_COMMIT': backend_commit,
        'FRONTEND_GIT_COMMIT': short_commit(ROOT.parent / 'friendo-fe'),
        'BUILT_AT': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    }
    subprocess.run(['docker', 'compose', 'build', 'migrate', 'api', 'frontend'], env=build_env, check=True)
    subprocess.run(['docker', 'compose', 'stop', 'frontend', 'api'], check=True)
    frontend, backend = require_pair(args.base, docker_reserved_ports())
    env = {**os.environ, 'FRONTEND_PORT': str(frontend), 'BACKEND_PORT': str(backend)}
    subprocess.run(['docker', 'compose', 'up', '-d'], env=env, check=True)
    # Nginx resolves the API container address at startup; refresh after recreation.
    subprocess.run(['docker', 'compose', 'restart', 'frontend'], env=env, check=True)
    # start_tunnel(frontend)  # Temporary quick tunnel; replaced by the named tunnel.
    print('Friendo: https://friendo.sanea.dev')


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, OSError, subprocess.CalledProcessError) as error:
        print(f'Friendo startup failed: {error}', file=sys.stderr)
        sys.exit(1)
