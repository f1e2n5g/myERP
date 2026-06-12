-- Patch due_day for imported fixed_expenses
UPDATE fixed_expenses SET due_day=5 WHERE user_id='f1e2n5g' AND name IN ('World Gym','Youtube Premium','Google One');
UPDATE fixed_expenses SET due_day=15 WHERE user_id='f1e2n5g' AND name IN ('遠傳電信(99)','遠傳電信(799)');
UPDATE fixed_expenses SET next_due_date='2027-03-15' WHERE user_id='f1e2n5g' AND name='汽車丙式保險';
SELECT name, amount, due_day, next_due_date FROM fixed_expenses WHERE user_id='f1e2n5g' ORDER BY name;
