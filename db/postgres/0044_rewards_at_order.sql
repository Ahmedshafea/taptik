-- Rewards the guest can use while ordering. A reward now says what it gives, so the
-- order can price it: a menu item free ('item'), any item of a section free ('section'),
-- a percentage off ('percent') or an amount off ('amount'). With no kind it stays a
-- reward the cashier hands over, as before.
alter table program_rewards add column if not exists reward_kind text;
alter table program_rewards add column if not exists reward_item_id text;
alter table program_rewards add column if not exists reward_section_id text;
alter table program_rewards add column if not exists reward_value numeric(12,2);
-- a stamps program's one reward (and a points program with no rewards list)
alter table programs add column if not exists reward_kind text;
alter table programs add column if not exists reward_item_id text;
alter table programs add column if not exists reward_section_id text;
alter table programs add column if not exists reward_value numeric(12,2);

-- The reward used on an order: held while the order is open, used (taken off the card)
-- once it is served, released if it is cancelled. The reward's terms are copied, so a
-- later change to the program does not change an order already placed.
alter table orders add column if not exists reward_card_id text;
alter table orders add column if not exists reward_title text;
alter table orders add column if not exists reward_kind text;
alter table orders add column if not exists reward_item_id text;
alter table orders add column if not exists reward_section_id text;
alter table orders add column if not exists reward_value numeric(12,2);
alter table orders add column if not exists reward_points integer not null default 0;
alter table orders add column if not exists reward_stamps integer not null default 0;
alter table orders add column if not exists reward_discount numeric(12,2) not null default 0;
alter table orders add column if not exists reward_status text;
create index if not exists orders_reward_held_idx on orders(reward_card_id) where reward_status = 'held';
