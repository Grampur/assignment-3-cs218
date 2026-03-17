'use strict';

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DATABASE_FILE = path.join(__dirname, 'orders.db');

const connection = new sqlite3.Database(DATABASE_FILE, (error) => {
  if (error) {
    console.error('db connection failed:', error.message);
    process.exit(1);
  }

  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    severity: 'info',
    message: ` connection at ${DATABASE_FILE}`,
  }));
});

connection.serialize(() => {
  connection.run('PRAGMA journal_mode = WAL');

  connection.run(`
    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  connection.run(`
    CREATE TABLE IF NOT EXISTS ledger (
      ledger_id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(order_id)
    )
  `);

  connection.run(`
    CREATE TABLE IF NOT EXISTS idempotency_records (
      idempotency_key TEXT PRIMARY KEY,
      request_hash TEXT NOT NULL,
      response_body TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
});

function execute(sqlStatement, parameters = []) {
  return new Promise((resolve, reject) => {
    connection.run(sqlStatement, parameters, function (error) {
      if (error) return reject(error);
      resolve(this);
    });
  });
}

function fetchOne(sqlStatement, parameters = []) {
  return new Promise((resolve, reject) => {
    connection.get(sqlStatement, parameters, (error, row) => {
      if (error) return reject(error);
      resolve(row);
    });
  });
}

function runAtomic(batchStatements) {
  return new Promise((resolve, reject) => {
    connection.serialize(() => {
      connection.run('BEGIN TRANSACTION', (error) => {
        if (error) return reject(error);
      });

      for (const { sql, params } of batchStatements) {
        connection.run(sql, params, (error) => {
          if (error) {
            connection.run('ROLLBACK');
            return reject(error);
          }
        });
      }

      connection.run('COMMIT', (error) => {
        if (error) {
          connection.run('ROLLBACK');
          return reject(error);
        }
        resolve();
      });
    });
  });
}

module.exports = {
  dbRun: execute,
  dbGet: fetchOne,
  dbTransaction: runAtomic,
};