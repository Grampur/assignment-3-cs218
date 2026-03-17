'use strict';

const express = require('express');
const crypto = require('crypto');
const { v4: generateUuid } = require('uuid');
const { dbGet, dbTransaction } = require('../db');
const logger = require('../middleware/logger');

const router = express.Router();

function createPayloadHash(data) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(data))
    .digest('hex');
}

router.post('/', async (req, res) => {
  const traceId = req.requestId;
  const replayToken = req.headers['idempotency-key'];

  let simulateFailure = false;
  if (req.headers['x-debug-fail-after-commit'] === 'true') {
    simulateFailure = true;
  }

  logger('info', traceId, 'posting order submission', {
    replay_token: replayToken,
    simulate_failure: simulateFailure,
  });

  const { customer_id, item_id, quantity } = req.body;

  const bodyFingerprint = createPayloadHash({
    customer_id,
    item_id,
    quantity,
  });

  try {
    const priorRecord = await dbGet(
      'SELECT * FROM idempotency_records WHERE idempotency_key = ?',
      [replayToken]
    );

    if (priorRecord) {
      if (priorRecord.request_hash !== bodyFingerprint) {
        logger('warn', traceId, 'idempotency conflict detected', {
          replay_token: replayToken,
        });

        return res.status(409).json({
          error: 'this idempotency key was already used with different data',
          request_id: traceId,
        });
      }

      logger('info', traceId, 'returning stored result', {
        replay_token: replayToken,
      });

      return res
        .status(priorRecord.status_code)
        .json(JSON.parse(priorRecord.response_body));
    }

    const newOrderUuid = generateUuid();
    const newLedgerUuid = generateUuid();
    const timestamp = new Date().toISOString();

    const apiResponse = {
      order_id: newOrderUuid,
      status: 'created',
    };

    const httpCode = 201;

    await dbTransaction([
      {
        sql: 'INSERT INTO orders (order_id, customer_id, item_id, quantity, created_at) VALUES (?, ?, ?, ?, ?)',
        params: [newOrderUuid, customer_id, item_id, quantity, timestamp],
      },
      {
        sql: 'INSERT INTO ledger (ledger_id, order_id, customer_id, created_at) VALUES (?, ?, ?, ?)',
        params: [newLedgerUuid, newOrderUuid, customer_id, timestamp],
      },
      {
        sql: 'INSERT INTO idempotency_records (idempotency_key, request_hash, response_body, status_code, created_at) VALUES (?, ?, ?, ?, ?)',
        params: [
          replayToken,
          bodyFingerprint,
          JSON.stringify(apiResponse),
          httpCode,
          timestamp,
        ],
      },
    ]);

    logger('info', traceId, 'order successfully created', {
      order_id: newOrderUuid,
      ledger_id: newLedgerUuid,
      replay_token: replayToken,
    });

    if (simulateFailure) {
      logger('warn', traceId, 'Commit succeeded, response failed.', {
        order_id: newOrderUuid,
      });
      req.socket.destroy();
      return;
    }

    return res.status(httpCode).json(apiResponse);

  } catch (error) {
    logger('error', traceId, 'failure during order processing', {
      message: error.message,
    });

    return res.status(500).json({
      error: 'an unexpected error occurred while creating the order',
      request_id: traceId,
    });
  }
});

router.get('/:order_id', async (req, res) => {
  const traceId = req.requestId;
  const { order_id: orderLookup } = req.params;

  logger('info', traceId, 'getting order details', {
    order_id: orderLookup,
  });

  try {
    const orderRow = await dbGet(
      'SELECT * FROM orders WHERE order_id = ?',
      [orderLookup]
    );

    if (!orderRow) {
      logger('warn', traceId, 'order does not exist', {
        order_id: orderLookup,
      });

      return res.status(404).json({
        error: `no order found for id ${orderLookup}`,
        request_id: traceId,
      });
    }

    const ledgerRow = await dbGet(
      'SELECT * FROM ledger WHERE order_id = ?',
      [orderLookup]
    );

    return res.status(200).json({
      order_id: orderRow.order_id,
      customer_id: orderRow.customer_id,
      item_id: orderRow.item_id,
      quantity: orderRow.quantity,
      status: 'created',
      created_at: orderRow.created_at,
      ledger: ledgerRow
        ? {
          ledger_id: ledgerRow.ledger_id,
          created_at: ledgerRow.created_at,
        }
        : null,
    });

  } catch (error) {
    logger('error', traceId, 'error retrieving order information', {
      message: error.message,
    });

    return res.status(500).json({
      error: 'unable to fetch order at this time',
      request_id: traceId,
    });
  }
});

module.exports = router;