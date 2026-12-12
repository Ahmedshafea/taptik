-- One key per phone number, per shop: the local form of the number (01012345678),
-- whatever way it was typed (+20 10 1234 5678, ٠١٠١٢٣٤٥٦٧٨, 201012345678). Orders
-- and loyalty customers carry it, so a customer's orders are found by the number
-- they gave, and a guest who orders and later joins the loyalty program is the
-- same person in both. Mirrors phoneKey() in src/lib/phone.ts.

create or replace function public.phone_key(country text, phone text) returns text
language plpgsql immutable as $$
declare
  digits text := regexp_replace(translate(coalesce(phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g');
  dial text;
  pattern text;
  local_part text;
begin
  if digits = '' then
    return null;
  end if;
  case upper(coalesce(country, ''))
    when 'EG' then dial := '20';  pattern := '^01[0125][0-9]{8}$';
    when 'SA' then dial := '966'; pattern := '^05[0-9]{8}$';
    when 'AE' then dial := '971'; pattern := '^05[0-9]{8}$';
    when 'KW' then dial := '965'; pattern := '^[569][0-9]{7}$';
    when 'QA' then dial := '974'; pattern := '^[3567][0-9]{7}$';
    when 'BH' then dial := '973'; pattern := '^[36][0-9]{7}$';
    when 'OM' then dial := '968'; pattern := '^[79][0-9]{7}$';
    when 'JO' then dial := '962'; pattern := '^07[789][0-9]{7}$';
    when 'IQ' then dial := '964'; pattern := '^07[0-9]{9}$';
    when 'MA' then dial := '212'; pattern := '^0[5-7][0-9]{8}$';
    when 'DZ' then dial := '213'; pattern := '^0[5-7][0-9]{8}$';
    when 'TN' then dial := '216'; pattern := '^[2459][0-9]{7}$';
    when 'LY' then dial := '218'; pattern := '^0[89][0-9]{8}$';
    when 'SD' then dial := '249'; pattern := '^0[19][0-9]{8}$';
    when 'TR' then dial := '90';  pattern := '^05[0-9]{9}$';
    when 'US' then dial := '1';   pattern := '^[0-9]{10}$';
    when 'GB' then dial := '44';  pattern := '^07[0-9]{9}$';
    else dial := ''; pattern := '^[0-9]{7,15}$';
  end case;
  if dial <> '' and left(digits, length(dial)) = dial and digits !~ pattern then
    local_part := substr(digits, length(dial) + 1);
    if local_part ~ pattern then
      return local_part;
    end if;
    if ('0' || local_part) ~ pattern then
      return '0' || local_part;
    end if;
  end if;
  return digits;
end;
$$;

alter table orders add column if not exists customer_key text;
alter table customers add column if not exists phone_key text;

-- kept by the database itself, so every way an order or a customer is written sets it
create or replace function public.set_order_customer_key() returns trigger
language plpgsql as $$
begin
  new.customer_key := public.phone_key((select country from merchants where id = new.merchant_id), new.customer_phone);
  return new;
end;
$$;

create or replace function public.set_customer_phone_key() returns trigger
language plpgsql as $$
begin
  new.phone_key := public.phone_key((select country from merchants where id = new.merchant_id), new.phone);
  return new;
end;
$$;

drop trigger if exists orders_customer_key on orders;
create trigger orders_customer_key before insert or update of customer_phone on orders
  for each row execute function public.set_order_customer_key();

drop trigger if exists customers_phone_key on customers;
create trigger customers_phone_key before insert or update of phone on customers
  for each row execute function public.set_customer_phone_key();

-- the numbers already on file
update orders o set customer_key = public.phone_key(m.country, o.customer_phone)
  from merchants m where m.id = o.merchant_id and o.customer_phone is not null;
update customers c set phone_key = public.phone_key(m.country, c.phone)
  from merchants m where m.id = c.merchant_id;

create index if not exists orders_customer_key_idx on orders (merchant_id, customer_key) where customer_key is not null;
create index if not exists customers_phone_key_idx on customers (merchant_id, phone_key);
