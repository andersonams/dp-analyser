CREATE TABLE reader_candidates (
  id uuid PRIMARY KEY,
  company_id uuid NOT NULL,
  import_id uuid NOT NULL,
  reader_version text NOT NULL,
  fingerprint text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accept', 'reject')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (import_id, reader_version, fingerprint),
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id)
);
