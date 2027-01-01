-- Keep assessment question banks in the private GitHub repository.
-- D1 retains only version metadata and the immutable Git blob reference.
ALTER TABLE assessment_versions ADD COLUMN bank_path TEXT;
ALTER TABLE assessment_versions ADD COLUMN bank_sha TEXT;

-- Remove any previously imported encrypted question-bank payloads from D1.
UPDATE assessment_versions
SET content_ciphertext = '', enabled = 0;

-- Reconnect existing version 1.0 links to the corresponding private GitHub blobs.
UPDATE assessment_versions
SET title = 'آزمون افسردگی بک (BDI-II)',
    enabled = 1,
    config_json = '{"itemCount":21}',
    bank_path = 'banks/bdi-ii-fa/1.0.json',
    bank_sha = 'ca27c9151ca8fbc7c2d22e8b7ff274a4e8b0b675'
WHERE assessment_id = 'bdi-ii-fa' AND version = '1.0';

UPDATE assessment_versions
SET title = 'پرسشنامه اضطراب بک (BAI)',
    enabled = 1,
    config_json = '{"itemCount":21}',
    bank_path = 'banks/bai-21-fa/1.0.json',
    bank_sha = '96f7f5f3544d28d858d84ad504c78c47d0196270'
WHERE assessment_id = 'bai-21-fa' AND version = '1.0';
