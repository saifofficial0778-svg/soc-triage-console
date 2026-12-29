import { userInfo } from 'node:os';

// Replace with authenticated session identity when login is available.
export const localName = 'local:' + userInfo().username;

export function localActor(db) {
  db.prepare(`INSERT INTO users(username,password_hash) VALUES (?, '!')
    ON CONFLICT(username) DO NOTHING`).run(localName);
  return db.prepare('SELECT id FROM users WHERE username=?').get(localName).id;
}
