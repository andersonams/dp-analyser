ALTER TABLE employments ADD COLUMN cpf text CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$');
CREATE UNIQUE INDEX employments_company_cpf ON employments(company_id, cpf) WHERE cpf IS NOT NULL;
CREATE TABLE employment_origins (
  company_id uuid NOT NULL,
  employment_id uuid NOT NULL,
  source_company text NOT NULL,
  PRIMARY KEY (company_id, employment_id, source_company),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id)
);
