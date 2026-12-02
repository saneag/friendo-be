const { before, after } = require('node:test');
const { startServer, stopServer } = require('./support/server.cjs');

before(startServer, { timeout: 180000 });
after(stopServer);

require('./integrity/auth-and-posts.cjs');
require('./integrity/ownership-and-uploads.cjs');
require('./integrity/feed-and-validation.cjs');
require('./integrity/sessions-and-sanitizing.cjs');
require('./integrity/input-and-image-checks.cjs');
require('./integrity/devices-and-cookies.cjs');
require('./integrity/deleted-users.cjs');
require('./integrity/limits-and-sidebar.cjs');
require('./integrity/comments-and-ordering.cjs');
