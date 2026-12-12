import { Op } from 'sequelize';
import { Account, Category, Transaction, sequelize } from '../models/index.js';

const TRANSACTION_TYPES = ['expense', 'income', 'transfer'];

function parseInteger(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return null;
  return parsed;
}

function monthRange(month, year) {
  const lastDay = new Date(year, month, 0).getDate();
  const pad = (value) => String(value).padStart(2, '0');
  return {
    start: `${year}-${pad(month)}-01`,
    end: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

function balanceDelta(type, amount) {
  const value = Number(amount);
  return type === 'income' ? value : -value;
}

function validateTransaction(body, { partial = false } = {}) {
  if (!partial || body.type !== undefined) {
    if (!TRANSACTION_TYPES.includes(body.type)) {
      return 'type must be expense, income, or transfer';
    }
  }

  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      return 'amount must be greater than 0';
    }
  }

  if (!partial || body.account_id !== undefined) {
    if (!body.account_id) {
      return 'account_id is required';
    }
  }

  if (!partial || body.occurred_at !== undefined) {
    if (!body.occurred_at || Number.isNaN(Date.parse(body.occurred_at))) {
      return 'occurred_at must be a valid date';
    }
  }

  const type = body.type;
  if ((type === 'expense' || (!partial && type === 'expense')) && !body.category_id) {
    return 'category_id is required for expenses';
  }

  if (type === 'transfer' || (!partial && type === 'transfer')) {
    if (!body.to_account_id) {
      return 'to_account_id is required for transfers';
    }
    if (Number(body.to_account_id) === Number(body.account_id)) {
      return 'to_account_id must differ from account_id';
    }
  }

  return null;
}

function toPayload(body, userId, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.type !== undefined) payload.type = body.type;
  if (!partial || body.amount !== undefined) payload.amount = body.amount;
  if (!partial || body.category_id !== undefined) {
    payload.category_id = body.category_id || null;
  }
  if (!partial || body.account_id !== undefined) payload.account_id = body.account_id;
  if (!partial || body.to_account_id !== undefined) {
    payload.to_account_id = body.to_account_id || null;
  }
  if (!partial || body.note !== undefined) payload.note = body.note?.trim() || null;
  if (!partial || body.occurred_at !== undefined) payload.occurred_at = body.occurred_at;
  if (!partial) payload.user_id = userId;
  return payload;
}

function normalizeTransactionFields(transaction) {
  const next = { ...transaction };
  if (next.type === 'transfer') {
    next.category_id = null;
  } else {
    next.to_account_id = null;
  }
  return next;
}

function includes() {
  return [
    { model: Category, as: 'Category' },
    { model: Account, as: 'Account' },
    { model: Account, as: 'ToAccount' },
  ];
}

async function assertAccount(req, accountId, transaction) {
  return Account.findOne({
    where: { id: accountId, user_id: req.user.id, is_active: true },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
}

async function assertCategory(req, categoryId) {
  if (!categoryId) return true;
  const category = await Category.findOne({
    where: { id: categoryId, user_id: req.user.id, is_active: true },
  });
  return category;
}

function importFingerprint(transaction) {
  return JSON.stringify([
    transaction.type,
    Number(transaction.amount).toFixed(2),
    transaction.category_id ?? null,
    transaction.account_id,
    transaction.to_account_id ?? null,
    transaction.occurred_at,
    String(transaction.note || '').trim(),
  ]);
}

function validateImportedTransaction(item) {
  const error = validateTransaction(item);
  if (error) return error;

  const amount = Number(item.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 'amount must be a valid positive number';
  const occurredAt = String(item.occurred_at || '');
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(occurredAt)
    ? new Date(`${occurredAt}T00:00:00.000Z`)
    : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== occurredAt) {
    return 'occurred_at must be a valid YYYY-MM-DD date';
  }
  if (item.note !== undefined && item.note !== null && String(item.note).length > 255) {
    return 'note must be 255 characters or fewer';
  }
  return null;
}

async function findOwnedTransaction(req, id) {
  return Transaction.findOne({
    where: { id, user_id: req.user.id },
    include: includes(),
  });
}

async function applyBalances(req, transaction, dbTransaction, multiplier = 1) {
  const amount = Number(transaction.amount);

  if (transaction.type === 'transfer') {
    const fromAccount = await assertAccount(req, transaction.account_id, dbTransaction);
    const toAccount = await assertAccount(req, transaction.to_account_id, dbTransaction);

    if (!fromAccount) {
      throw Object.assign(new Error('account_id must belong to an active account'), { status: 400 });
    }
    if (!toAccount) {
      throw Object.assign(new Error('to_account_id must belong to an active account'), { status: 400 });
    }

    await fromAccount.increment('balance', { by: -amount * multiplier, transaction: dbTransaction });
    await toAccount.increment('balance', { by: amount * multiplier, transaction: dbTransaction });
    return;
  }

  const account = await assertAccount(req, transaction.account_id, dbTransaction);
  if (!account) {
    throw Object.assign(new Error('account_id must belong to an active account'), { status: 400 });
  }

  await account.increment('balance', {
    by: balanceDelta(transaction.type, amount) * multiplier,
    transaction: dbTransaction,
  });
}

export async function list(req, res) {
  try {
    const where = { user_id: req.user.id };
    const month = req.query.month !== undefined ? parseInteger(req.query.month) : null;
    const year = req.query.year !== undefined ? parseInteger(req.query.year) : null;

    if (req.query.month !== undefined && (month === null || month < 1 || month > 12)) {
      return res.status(400).json({ success: false, message: 'month must be between 1 and 12' });
    }
    if (req.query.year !== undefined && (year === null || year < 1)) {
      return res.status(400).json({ success: false, message: 'year must be a valid integer' });
    }
    if ((month && !year) || (year && !month)) {
      return res.status(400).json({ success: false, message: 'month and year are both required' });
    }
    if (month && year) {
      const { start, end } = monthRange(month, year);
      where.occurred_at = { [Op.between]: [start, end] };
    }
    if (req.query.type) {
      if (!TRANSACTION_TYPES.includes(req.query.type)) {
        return res.status(400).json({ success: false, message: 'type must be expense, income, or transfer' });
      }
      where.type = req.query.type;
    }

    const transactions = await Transaction.findAll({
      where,
      include: includes(),
      order: [['occurred_at', 'DESC'], ['id', 'DESC']],
    });

    res.json({ success: true, data: transactions });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function importCsv(req, res) {
  const items = req.body?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
    return res.status(400).json({ success: false, message: 'items must contain between 1 and 500 transactions' });
  }

  for (let index = 0; index < items.length; index += 1) {
    const error = validateImportedTransaction(items[index] || {});
    if (error) {
      return res.status(400).json({ success: false, message: `Row ${index + 2}: ${error}` });
    }
  }

  try {
    const result = await sequelize.transaction(async (t) => {
      const dates = items.map((item) => item.occurred_at).sort();
      const existing = await Transaction.findAll({
        where: {
          user_id: req.user.id,
          occurred_at: { [Op.between]: [dates[0], dates[dates.length - 1]] },
        },
        attributes: ['type', 'amount', 'category_id', 'account_id', 'to_account_id', 'occurred_at', 'note'],
        transaction: t,
      });
      const fingerprints = new Set(existing.map((item) => importFingerprint(item.toJSON())));
      let created = 0;
      let skippedDuplicates = 0;

      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const payload = normalizeTransactionFields({
          ...toPayload(item, req.user.id),
          category_id: item.category_id ? Number(item.category_id) : null,
          account_id: Number(item.account_id),
          to_account_id: item.to_account_id ? Number(item.to_account_id) : null,
        });
        const fingerprint = importFingerprint(payload);
        if (fingerprints.has(fingerprint)) {
          skippedDuplicates += 1;
          continue;
        }

        const fromAccount = await assertAccount(req, payload.account_id, t);
        if (!fromAccount) {
          throw Object.assign(new Error(`Row ${index + 2}: account does not belong to an active account`), { status: 400 });
        }
        if (payload.type === 'transfer') {
          const toAccount = await assertAccount(req, payload.to_account_id, t);
          if (!toAccount) {
            throw Object.assign(new Error(`Row ${index + 2}: destination account does not belong to an active account`), { status: 400 });
          }
        }
        if (payload.category_id) {
          const category = await assertCategory(req, payload.category_id);
          if (!category || category.type !== (payload.type === 'income' ? 'income' : 'expense')) {
            throw Object.assign(new Error(`Row ${index + 2}: category does not match the transaction type`), { status: 400 });
          }
        }

        const transaction = await Transaction.create(payload, { transaction: t });
        await applyBalances(req, transaction.toJSON(), t, 1);
        fingerprints.add(fingerprint);
        created += 1;
      }

      return { created, skippedDuplicates };
    });

    res.status(201).json({ success: true, data: result });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : 'Internal server error',
    });
  }
}

export async function getById(req, res) {
  try {
    const transaction = await findOwnedTransaction(req, req.params.id);
    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    res.json({ success: true, data: transaction });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function create(req, res) {
  try {
    const error = validateTransaction(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }
    if (!(await assertCategory(req, req.body.category_id))) {
      return res.status(400).json({ success: false, message: 'category_id must belong to an active category' });
    }

    const payload = normalizeTransactionFields(toPayload(req.body, req.user.id));

    const created = await sequelize.transaction(async (t) => {
      const transaction = await Transaction.create(payload, { transaction: t });
      await applyBalances(req, transaction.toJSON(), t, 1);
      return transaction;
    });

    await created.reload({ include: includes() });
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: 'Internal server error' });
  }
}

export async function update(req, res) {
  try {
    const existing = await Transaction.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const next = normalizeTransactionFields({
      ...existing.toJSON(),
      ...toPayload(req.body, req.user.id, { partial: true }),
    });

    const error = validateTransaction(next, { partial: true });
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    if (next.type === 'expense' && !next.category_id) {
      return res.status(400).json({ success: false, message: 'category_id is required for expenses' });
    }
    if (!(await assertCategory(req, next.category_id))) {
      return res.status(400).json({ success: false, message: 'category_id must belong to an active category' });
    }

    await sequelize.transaction(async (t) => {
      await applyBalances(req, existing.toJSON(), t, -1);
      await existing.update(toPayload(next, req.user.id, { partial: true }), { transaction: t });
      await applyBalances(req, next, t, 1);
    });

    await existing.reload({ include: includes() });
    res.json({ success: true, data: existing });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: 'Internal server error' });
  }
}

export async function remove(req, res) {
  try {
    const existing = await Transaction.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    await sequelize.transaction(async (t) => {
      await applyBalances(req, existing.toJSON(), t, -1);
      await existing.destroy({ transaction: t });
    });

    res.json({ success: true, data: existing });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
