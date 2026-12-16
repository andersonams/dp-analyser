CREATE TABLE employments (
  id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
  registration text, name text NOT NULL, UNIQUE (company_id, id), UNIQUE (company_id, registration)
);
CREATE TABLE imports (
  id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
  file_hash text NOT NULL, reader_version text NOT NULL, author_id uuid NOT NULL REFERENCES users(id),
  period_start date, period_end date, created_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1, payload jsonb NOT NULL,
  UNIQUE (company_id, id), UNIQUE (company_id, file_hash)
);
CREATE TABLE facts (
  id uuid PRIMARY KEY, company_id uuid NOT NULL, employment_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('journey', 'balance')), civil_date date NOT NULL,
  UNIQUE (company_id, employment_id, kind, civil_date), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id)
);
CREATE TABLE fact_versions (
  id uuid PRIMARY KEY, company_id uuid NOT NULL, fact_id uuid NOT NULL,
  fingerprint text NOT NULL, content jsonb NOT NULL,
  UNIQUE (company_id, id), UNIQUE (fact_id, fingerprint),
  FOREIGN KEY (company_id, fact_id) REFERENCES facts(company_id, id)
);
CREATE TABLE sources (
  company_id uuid NOT NULL, import_id uuid NOT NULL, version_id uuid NOT NULL,
  page integer, source_date date, PRIMARY KEY (import_id, version_id),
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id),
  FOREIGN KEY (company_id, version_id) REFERENCES fact_versions(company_id, id)
);
CREATE TABLE decisions (
  id uuid PRIMARY KEY, company_id uuid NOT NULL, import_id uuid NOT NULL,
  author_id uuid NOT NULL REFERENCES users(id), revision integer NOT NULL,
  content jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id)
);
CREATE TABLE diagnostics (
  id uuid PRIMARY KEY, company_id uuid NOT NULL, import_id uuid NOT NULL, content jsonb NOT NULL,
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id)
);
