'use strict';

const express = require('express');
const requestId = require('./middleware/requestId');
const ordersRouter = require('./routes/orders');

const app = express();

app.use(express.json());
app.use(requestId);

app.use('/orders', ordersRouter);

app.use((req, res) => {
  res.status(404).json({ 
    error: 'not found', 
    request_id: req.requestId 
  });
});

app.use((err, req, res, _next) => {
  const log = require('./middleware/logger');

  log(
    'error',
    req.requestId,
    'Unhandled error',
    { error: err.message }
  );

  res.status(500).json({
    error: 'Internal server error',
    request_id: req.requestId,
  });
});

module.exports = app;
