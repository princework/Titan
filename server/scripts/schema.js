// Prints every Data Store table and column as JSON.
import { TABLES, columnsOf } from '../src/catalyst-schema.js';
console.log(JSON.stringify(Object.fromEntries(Object.keys(TABLES).map((n) => [n, columnsOf(n)])), null, 2));
