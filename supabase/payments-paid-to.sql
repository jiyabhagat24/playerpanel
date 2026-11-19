-- What the player's screenshot says the money was paid to (name and UPI), as read. Our account stays in
-- payment_account_id and is only set when the screenshot matches one of ours. Applied 19 Nov 2026.
alter table payments add column if not exists paid_to text check (paid_to is null or length(paid_to) <= 200);
