-- Push 元大人壽 過期保單 到 reminders
-- 該保單 next_due_date = 2025-12-10 已是過去式,加一筆提醒讓使用者知道要追蹤
INSERT INTO reminders (id, user_id, title, type, cadence, due_date, target_person, active, note, created_at)
VALUES (
  'overdue-yuan-da-life-2025-12-10',
  'f1e2n5g',
  '元大人壽 幸扶一生 過期未繳',
  'insurance',
  'once',
  '2025-12-10',
  'self',
  1,
  '從資產管理系統 CSV 匯入,2025-12-10 為下次繳費日(已過 6 個月),請確認是否已繳費或需要更新狀態',
  datetime('now')
);
SELECT id, title, due_date, active, note FROM reminders WHERE user_id='f1e2n5g';
