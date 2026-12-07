import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
export const records = sqliteTable('records', {
 id: text('id').primaryKey(), owner: text('owner').notNull(), kind: text('kind').notNull(), clientId: text('client_id').notNull().default(''), data: text('data').notNull(), version: integer('version').notNull().default(1), updatedAt: text('updated_at').notNull()
}, t => [index('records_owner_kind').on(t.owner,t.kind)]);
export const audit = sqliteTable('audit', {id:text('id').primaryKey(),owner:text('owner').notNull(),action:text('action').notNull(),recordId:text('record_id').notNull(),at:text('at').notNull()});
