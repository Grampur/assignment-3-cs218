'use strict';

const app = require('./app');

const PORT = 3000;

app.listen(PORT, () => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: `Order API listening on port ${PORT}`,
  }));
});
