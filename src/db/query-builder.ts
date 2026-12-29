import { execute, mssql, query } from "@/db";

type Column = { table: Table; sqlName: string; property: string };
type Table = { sqlName: string; columns: Record<string, Column> };
type Condition = { kind: string; args: unknown[] };

const quote = (value: string) => `[${value.replace(/]/g, "]]" )}]`;

function columnSql(column: Column, alias: string) {
  return alias ? `${alias}.${quote(column.sqlName)}` : quote(column.sqlName);
}

function conditionSql(condition: Condition | undefined, params: Record<string, { value: unknown; type: any }>, aliasByTable: Map<Table, string>): string {
  if (!condition) return "1=1";
  const [left, right] = condition.args;
  if (condition.kind === "and" || condition.kind === "or") {
    return `(${(condition.args as Condition[]).map(item => conditionSql(item, params, aliasByTable)).join(condition.kind === "and" ? " AND " : " OR ")})`;
  }
  const leftSql = columnSql(left as Column, aliasByTable.get((left as Column).table)!);
  if (condition.kind === "in") {
    const values = right as unknown[];
    if (!values.length) return "1=0";
    return `${leftSql} IN (${values.map(value => addParam(params, value)).join(", ")})`;
  }
  const operator = condition.kind === "eq" ? "=" : condition.kind === "gte" ? ">=" : condition.kind === "lte" ? "<=" : "=";
  if (right === null) return `${leftSql} IS ${operator === "=" ? "NULL" : "NOT NULL"}`;
  // Join conditions compare two columns, not a column and a value.
  if (isColumn(right)) return `${leftSql} ${operator} ${columnSql(right, aliasByTable.get(right.table)!)}`;
  return `${leftSql} ${operator} ${addParam(params, right)}`;
}

function addParam(params: Record<string, { value: unknown; type: any }>, value: unknown) {
  let index = Object.keys(params).length;
  // Not "p0", "p1": the ODBC driver declares its own @P1, @P2... in the same batch.
  while (params[`qb${index}`]) index += 1;
  const name = `qb${index}`;
  const type = typeof value === "number" ? mssql.Int : value instanceof Date ? mssql.DateTime2 : typeof value === "boolean" ? mssql.Bit : mssql.NVarChar;
  params[name] = { value, type };
  return `@${name}`;
}

/** Drop undefined values: undefined means "not provided", null means "store NULL". */
function definedEntries(row: Record<string, unknown>) {
  return Object.entries(row).filter(([, value]) => value !== undefined);
}

/** Tables keyed by an `id` column have no database default, so the ID is generated here. */
function withGeneratedId(table: Table, row: Record<string, unknown>) {
  return table.columns.id && row.id == null ? { ...row, id: crypto.randomUUID() } : row;
}

function mapRow(row: Record<string, unknown>, selection: unknown, table: Table): unknown {
  if (!selection) {
    return Object.fromEntries(Object.entries(table.columns).map(([property, column]) => [property, row[property] ?? row[column.sqlName]]));
  }
  if (isTable(selection)) {
    return Object.fromEntries(Object.keys(selection.columns).map(property => [property, row[`${selection.sqlName}__${property}`] ?? row[property]]));
  }
  if (isColumn(selection)) return row[selection.property];
  if (typeof selection !== "object" || selection === null) return selection;
  return Object.fromEntries(Object.entries(selection as Record<string, unknown>).map(([key, value]) => {
    if (isColumn(value)) return [key, row[`${value.table.sqlName}__${value.property}`] ?? row[value.property]];
    return [key, mapRow(row, value, table)];
  }));
}

function isColumn(value: unknown): value is Column {
  return Boolean(value && typeof value === "object" && "table" in value && "sqlName" in value);
}

function isTable(value: unknown): value is Table {
  return Boolean(value && typeof value === "object" && "sqlName" in value && "columns" in value);
}

export const eq = (left: Column, right: unknown): Condition => ({ kind: "eq", args: [left, right] });
export const and = (...args: Condition[]): Condition => ({ kind: "and", args });
export const or = (...args: Condition[]): Condition => ({ kind: "or", args });
export const inArray = (left: Column, right: unknown[]): Condition => ({ kind: "in", args: [left, right] });
export const gte = (left: Column, right: unknown): Condition => ({ kind: "gte", args: [left, right] });
export const lte = (left: Column, right: unknown): Condition => ({ kind: "lte", args: [left, right] });
export const desc = (column: Column) => ({ column, direction: "DESC" as const });

class SelectBuilder {
  private source!: Table;
  private selection: unknown;
  private joins: { table: Table; condition: Condition }[] = [];
  private whereCondition?: Condition;
  private ordering: { column: Column; direction: string }[] = [];
  private maxRows?: number;

  constructor(selection?: unknown) { this.selection = selection; }
  from(table: Table) { this.source = table; return this; }
  leftJoin(table: Table, condition: Condition) { this.joins.push({ table, condition }); return this; }
  where(condition: Condition | undefined) { this.whereCondition = condition; return this; }
  orderBy(...ordering: { column: Column; direction: string }[]) { this.ordering = ordering; return this; }
  limit(value: number) { this.maxRows = value; return this; }
  then<TResult1 = any[], TResult2 = never>(onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) {
    return this.run().then(onfulfilled, onrejected);
  }
  private async run() {
    const params: Record<string, { value: unknown; type: any }> = {};
    const aliases = new Map<Table, string>([[this.source, "t0"], ...this.joins.map((join, index) => [join.table, `t${index + 1}`] as [Table, string])]);
    // Select each column once: mssql merges same-named result columns into an array.
    const columns = this.selection ? [...new Set(selectColumns(this.selection, aliases))] : Object.keys(this.source.columns).map(property => `${columnSql(this.source.columns[property], "t0")} AS ${quote(property)}`);
    const joinSql = this.joins.map(join => ` LEFT JOIN ${quote(join.table.sqlName)} ${aliases.get(join.table)} ON ${conditionSql(join.condition, params, aliases)}`).join("");
    const where = conditionSql(this.whereCondition, params, aliases);
    const order = this.ordering.length ? ` ORDER BY ${this.ordering.map(item => `${columnSql(item.column, aliases.get(item.column.table)!)} ${item.direction}`).join(", ")}` : "";
    const top = this.maxRows ? `TOP ${this.maxRows} ` : "";
    const rows = await query<Record<string, unknown>>(`SELECT ${top}${columns.join(", ")} FROM ${quote(this.source.sqlName)} t0${joinSql} WHERE ${where}${order}`, params);
    return rows.map(row => mapRow(row, this.selection, this.source));
  }
}

class MutationBuilder {
  private data: Record<string, unknown> | Record<string, unknown>[] = {};
  private changes: Record<string, unknown> = {};
  private condition?: Condition;
  private returningRows = false;
  constructor(private readonly operation: "insert" | "update" | "delete", private readonly table: Table) {}
  values(data: Record<string, unknown> | Record<string, unknown>[]) { this.data = data; return this; }
  set(data: Record<string, unknown>) { this.changes = data; return this; }
  where(condition: Condition) { this.condition = condition; return this; }
  returning() { this.returningRows = true; return this; }
  then<TResult1 = any[], TResult2 = never>(onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) { return this.run().then(onfulfilled, onrejected); }
  private async run() {
    const rows = Array.isArray(this.data) ? this.data : [this.data];
    const results: unknown[] = [];
    for (const row of rows) {
      const params: Record<string, { value: unknown; type: any }> = {};
      let sql: string;
      if (this.operation === "insert") {
        const entries = definedEntries(withGeneratedId(this.table, row));
        sql = `INSERT INTO ${quote(this.table.sqlName)} (${entries.map(([key]) => quote(this.table.columns[key]?.sqlName ?? key)).join(", ")}) OUTPUT INSERTED.* VALUES (${entries.map(([, value]) => addParam(params, value)).join(", ")})`;
      } else if (this.operation === "update") {
        const entries = definedEntries(this.changes);
        sql = `UPDATE ${quote(this.table.sqlName)} SET ${entries.map(([key, value]) => `${quote(this.table.columns[key]?.sqlName ?? key)} = ${addParam(params, value)}`).join(", ")} OUTPUT INSERTED.* WHERE ${conditionSql(this.condition, params, new Map([[this.table, ""]]))}`;
      } else {
        sql = `DELETE FROM ${quote(this.table.sqlName)} OUTPUT DELETED.* WHERE ${conditionSql(this.condition, params, new Map([[this.table, ""]]))}`;
      }
      if (this.returningRows) {
        const returnedRows = await query<Record<string, unknown>>(sql, params);
        results.push(...returnedRows.map(row => mapRow(row, undefined, this.table)));
      }
      else await execute(sql.replace(" OUTPUT INSERTED.*", "").replace(" OUTPUT DELETED.*", ""), params);
    }
    return results;
  }
}

export const db = {
  select: (selection?: unknown) => new SelectBuilder(selection),
  insert: (table: Table) => new MutationBuilder("insert", table),
  update: (table: Table) => new MutationBuilder("update", table),
  delete: (table: Table) => new MutationBuilder("delete", table),
};

function selectColumns(selection: unknown, aliases: Map<Table, string>, prefix = ""): string[] {
  if (isColumn(selection)) return [`${columnSql(selection, aliases.get(selection.table)!)} AS ${quote(`${selection.table.sqlName}__${selection.property}`)}`];
  if (isTable(selection)) return Object.values(selection.columns).flatMap(column => selectColumns(column, aliases, prefix));
  if (!selection || typeof selection !== "object") return [];
  return Object.values(selection as Record<string, unknown>).flatMap(value => selectColumns(value, aliases, prefix));
}