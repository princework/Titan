// Data Store tables. Each has key columns (varchar 255, used to filter in the query) and the full record as JSON
// split over doc_1..doc_n (text, 10,000 characters each). `npm run schema` prints this for creating the tables.
// Key columns are prefixed k_ because Data Store reserves words such as "priority".
export const TEXT_MAX = 10000;
export const TABLES = {
  ProcessDefinition: { keys: ['process_key', 'status'], docs: 4 },
  AppUser: { keys: ['user_id'], docs: 1 },
  OrgMapping: { keys: ['user_id', 'role_key'], docs: 1 },
  ApprovalMatrix: { keys: ['workflow'], docs: 1 },
  SlaMatrix: { keys: ['sla_key'], docs: 1 },
  Holiday: { keys: ['date'], docs: 1 },
  Delegation: { keys: ['user_id'], docs: 1 },
  Store: { keys: ['store_code', 'brand', 'region'], docs: 1 },
  Competitor: { keys: ['brand'], docs: 1 },
  Poi: { keys: ['name'], docs: 1 },
  Demographic: { keys: ['area'], docs: 1 },
  Request: { keys: ['request_no', 'status', 'brand', 'region'], docs: 4 },
  Task: { keys: ['task_id', 'request_no', 'assignee', 'status'], docs: 2 },
  AuditLog: { keys: ['request_no'], docs: 2 },
  Asset: { keys: ['request_no', 'category'], docs: 1 },
  RoiModel: { keys: ['request_no'], docs: 1 },
};
export const columnsOf = (n) => [
  ...TABLES[n].keys.map((k) => ({ column_name: `k_${k}`, data_type: 'varchar', max_length: 255 })),
  ...Array.from({ length: TABLES[n].docs }, (_, i) => ({ column_name: `doc_${i + 1}`, data_type: 'text' })),
];
