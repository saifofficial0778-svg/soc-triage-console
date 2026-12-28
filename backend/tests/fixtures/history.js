// Used only with an isolated, migrated test database.
export function seedHistory(db) {
  db.exec(`
    INSERT INTO users(username,password_hash) VALUES ('reviewer',hex(randomblob(32)));
    INSERT INTO events(occurred_at_ms,platform,host,event_type,username,source_ip,source_file,line_number,raw_log)
    VALUES (100,'linux','lab','login_failed','dev','192.0.2.10','test.log',1,'test A'),
           (200,'linux','other','login_failed',NULL,NULL,'test.log',2,'test B'),
           (300,'linux','lab','login_failed','dev','192.0.2.10','test.log',3,'test C');
  `);
  const alert=db.prepare("INSERT INTO alerts VALUES (?,?,'Test login alert','high',?)");
  const link=db.prepare('INSERT INTO alert_events VALUES (?,?)');
  const review=db.prepare(`
    INSERT INTO cases(id,alert_id,status,created_at_ms,human_verdict,decided_by,decided_at_ms,decision_reason)
    VALUES (?,?,'reviewed',500,'false_positive',1,?,'Employee confirmed a password typo')
  `);
  for(let i=1;i<=10;i++){
    alert.run(i,i===9?'OTHER':'BF001',i===10?2000:400);
    link.run(i,i===1?1:i===10?3:2);
    if(i!==7) review.run(i,i,i===8?2200:i===10?2400:600+i);
  }
  link.run(1,2);
  db.exec(`
    UPDATE cases SET status='closed',close_reason='Confirmed' WHERE id=1;
    INSERT INTO cases(id,alert_id,created_at_ms) VALUES(7,7,500);
  `);
}
