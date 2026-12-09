-- Sessions keep only the SHA-256 (hex) of the cookie token; see sessionKey() in
-- src/lib/repo.ts. Rows written before this still hold the raw token: hash them in
-- place so nobody is signed out. Raw tokens are 68 characters and hashes 64, so
-- running this a second time changes nothing.
update sessions
   set id = encode(sha256(convert_to(id, 'UTF8')), 'hex')
 where length(id) <> 64;
