create table members (user_id uuid primary key references auth.users on delete cascade, book text not null check (book in ('main','test')));
create function my_book() returns text language sql stable security definer set search_path = public
  as $$ select book from members where user_id = auth.uid() $$;

create table flats (
  id uuid primary key default gen_random_uuid(), book text not null default my_book(),
  flat_no text not null, name text not null, phone text not null, unique (book, flat_no));
create table entries (
  id uuid primary key default gen_random_uuid(), book text not null default my_book(),
  kind text not null check (kind in ('maint','expense','transfer')),
  flat_id uuid references flats on delete set null, party text, month text, note text,
  amount numeric not null check (amount > 0), paid_on date not null,
  unique (flat_id, month));
create table settings (
  book text primary key, secretary_id uuid references flats on delete set null,
  monthly numeric not null default 0, transfer_fee numeric not null default 0, opening numeric not null default 0);
insert into settings (book) values ('main'), ('test');

alter table members enable row level security;
alter table flats enable row level security;
alter table entries enable row level security;
alter table settings enable row level security;
create policy own on flats for all using (book = my_book()) with check (book = my_book());
create policy own on entries for all using (book = my_book()) with check (book = my_book());
create policy own on settings for all using (book = my_book()) with check (book = my_book());
grant select, insert, update, delete on flats, entries, settings to authenticated;

-- records the fee and changes the owner together
create function transfer_flat(p_flat uuid, p_name text, p_phone text, p_amount numeric, p_date date)
returns void language plpgsql as $$
begin
  update flats set name = p_name, phone = p_phone where id = p_flat;
  insert into entries (kind, flat_id, party, amount, paid_on)
    select 'transfer', id, flat_no || ' – ' || name, p_amount, p_date from flats where id = p_flat;
end $$;

alter publication supabase_realtime add table flats, entries, settings;
