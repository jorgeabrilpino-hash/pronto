-- Written agreement of a payment term above 30 days (S3): the file the supplier attached.
-- Pronto stores it and does not verify it. Null for terms of 30 days or less, and for
-- invoices created before this column existed.
alter table public.invoices
  add column agreement_attachment_id uuid;
alter table public.invoices
  add constraint invoices_agreement_attachment_id_fkey
  foreign key (agreement_attachment_id) references public.attachments (id);
-- One file backs at most one invoice; the constraint also indexes the foreign key.
alter table public.invoices
  add constraint invoices_agreement_attachment_id_key unique (agreement_attachment_id);
