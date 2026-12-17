CREATE TABLE import_previews (
  id uuid PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES companies(id),
  author_id uuid NOT NULL REFERENCES users(id),
  file_hash text NOT NULL,
  reader_version text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '1 day',
  FOREIGN KEY (company_id, author_id) REFERENCES company_users(company_id, user_id)
);
