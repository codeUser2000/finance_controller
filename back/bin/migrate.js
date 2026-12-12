import { DataTypes } from 'sequelize';
import { sequelize } from '../models/index.js';

async function addColumnIfMissing(table, column, definition) {
  const queryInterface = sequelize.getQueryInterface();
  const description = await queryInterface.describeTable(table);
  if (!description[column]) {
    await queryInterface.addColumn(table, column, definition);
    console.log(`Added ${table}.${column}`);
  }
}

async function enforceUserOwnershipConstraints() {
  const queryInterface = sequelize.getQueryInterface();
  const ownershipTables = ['categories', 'accounts', 'transactions', 'goals'];

  for (const table of ownershipTables) {
    // These identifiers come only from the fixed allowlist above.
    const quotedTable = `\`${table}\``;
    const [missingRows] = await sequelize.query(
      `SELECT COUNT(*) AS count FROM ${quotedTable} WHERE user_id IS NULL`,
    );
    const missingCount = Number(missingRows[0]?.count || 0);
    if (missingCount > 0) {
      throw new Error(`Cannot require ${table}.user_id: ${missingCount} rows have no owner. Assign or remove those rows, then rerun migration.`);
    }

    const [orphanRows] = await sequelize.query(
      `SELECT COUNT(*) AS count FROM ${quotedTable} AS owned_rows LEFT JOIN users AS users ON users.id = owned_rows.user_id WHERE users.id IS NULL`,
    );
    const orphanCount = Number(orphanRows[0]?.count || 0);
    if (orphanCount > 0) {
      throw new Error(`Cannot add the ${table}.user_id foreign key: ${orphanCount} rows reference a missing user.`);
    }
  }

  for (const table of ownershipTables) {
    const [foreignKeys] = await sequelize.query(
      'SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = \'user_id\' AND REFERENCED_TABLE_NAME = \'users\' AND REFERENCED_COLUMN_NAME = \'id\'',
      { replacements: { table } },
    );
    for (const foreignKey of foreignKeys) {
      await queryInterface.removeConstraint(table, foreignKey.CONSTRAINT_NAME);
    }

    await queryInterface.changeColumn(table, 'user_id', {
      type: DataTypes.INTEGER,
      allowNull: false,
    });

    await queryInterface.addConstraint(table, {
      fields: ['user_id'],
      type: 'foreign key',
      name: `fk_${table}_user_id`,
      references: { table: 'users', field: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    });
  }
}

async function migrate() {
  try {
    await sequelize.authenticate();
    await sequelize.sync();

    const userIdColumn = {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
    };

    await addColumnIfMissing('categories', 'user_id', userIdColumn);
    await addColumnIfMissing('accounts', 'user_id', userIdColumn);
    await addColumnIfMissing('transactions', 'user_id', userIdColumn);
    await addColumnIfMissing('budget_items', 'is_active', {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    await addColumnIfMissing('budget_items', 'alert_threshold', {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 80,
    });
    await addColumnIfMissing('goals', 'user_id', userIdColumn);
    await addColumnIfMissing('goals', 'account_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'accounts',
        key: 'id',
      },
    });
    await addColumnIfMissing('transactions', 'to_account_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'accounts',
        key: 'id',
      },
    });
    await addColumnIfMissing('users', 'totp_secret', {
      type: DataTypes.STRING(64),
      allowNull: true,
    });
    await addColumnIfMissing('users', 'totp_enabled', {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await enforceUserOwnershipConstraints();

    console.log('Database tables created if they did not already exist.');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  }
}

migrate();
