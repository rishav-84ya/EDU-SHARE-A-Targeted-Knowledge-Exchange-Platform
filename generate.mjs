// Use one database definition. Expand inline references for MySQL 8.
import fs from 'node:fs'
const read = path => fs.readFileSync(path,'utf8')
const schema = read('schema.sql')
const mysql = schema.replace(/CREATE TABLE[^;]+;/g, table => {
  const keys=[]
  table = table.replace(/(\w+) INTEGER NOT NULL REFERENCES ([\w]+\(id\)(?: ON DELETE CASCADE)?)/g, (_,col,target)=>{
    keys.push('FOREIGN KEY ('+col+') REFERENCES '+target)
    return col+' INTEGER NOT NULL'
  })
  return table.replace(/\n\);$/, (keys.length?',\n '+keys.join(',\n '):'')+'\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;')
})
fs.writeFileSync('project.sql',mysql)
fs.writeFileSync('sqlite.json',JSON.stringify({
 schema:schema.replaceAll('AUTO_INCREMENT','AUTOINCREMENT').replaceAll('MEDIUMBLOB','BLOB'),
 seed:read('seed.sql')
},null,2)+'\n')
