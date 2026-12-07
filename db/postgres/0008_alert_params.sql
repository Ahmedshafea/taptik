-- Alerts keep their numbers and names as JSON; the text is built from the
-- translation files when shown, so an English dashboard gets English alerts.
-- title/body stay as the Arabic fallback for older rows.
alter table alerts add column if not exists params text;
