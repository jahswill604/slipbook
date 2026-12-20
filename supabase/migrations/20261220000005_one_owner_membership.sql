-- One business per account (V1), enforced in the database.
--
-- The app already refuses a second business, but a double tap on a phone or a
-- direct call to create_vendor() could still create extras. A partial unique
-- index makes the rule hold whatever calls the database.
--
-- Scope: owner memberships only. A user can still be staff of other
-- businesses later. If V2 allows several businesses per owner, drop this index.
--
-- Fails if an existing user already owns more than one vendor. The dev
-- database has one vendor per account, so it applies cleanly there.

create unique index vendor_members_one_owner_per_user_idx
  on public.vendor_members (user_id)
  where role = 'owner';
