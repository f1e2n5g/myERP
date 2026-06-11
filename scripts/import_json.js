import fs from 'fs';
import path from 'path';

const jsonPath = 'C:\\Users\\f1e2n\\Downloads\\晚燈手記_2026-06-11.json';
const sqlPath = path.join(process.cwd(), 'import.sql');

function parseMood(moodStr) {
  if (!moodStr) return null;
  const val = parseInt(moodStr, 10);
  if (!isNaN(val)) return val;
  
  const moodMap = {
    '😭': 1, '😢': 1, '😡': 1,
    '😰': 2, '😔': 2,
    '😐': 3, '🙂': 4,
    '😊': 5, '😀': 5, '❤️': 5,
    'sad': 1, 'depressed': 1, 'angry': 1,
    'anxious': 2, 'tired': 2, 'stressed': 2,
    'neutral': 3, 'calm': 4, 'okay': 3,
    'happy': 5, 'joyful': 5, 'loved': 5, 'excited': 5
  };
  
  return moodMap[moodStr.trim().toLowerCase()] ?? null;
}

function escapeSql(str) {
  if (str === null || str === undefined) return 'NULL';
  return `'${String(str).replace(/'/g, "''")}'`;
}

async function run() {
  try {
    console.log(`Reading JSON from ${jsonPath}...`);
    const rawData = fs.readFileSync(jsonPath, 'utf8');
    const data = JSON.parse(rawData);
    
    const entries = data.entries || [];
    console.log(`Found ${entries.length} entries.`);
    
    let sql = '-- Auto-generated import script\n';
    
    // Disable Foreign Key checks during transaction to avoid SQLite OR REPLACE conflicts,
    // and cleanup existing imported entries to ensure clean inserts.
    sql += `PRAGMA foreign_keys = OFF;\n\n`;
    
    // Ensure users exist
    sql += `INSERT OR IGNORE INTO users (id, email, plan, is_system, created_at, updated_at) VALUES ('f1e2n5g', 'f1e2n5g@dev.local', 'pro', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);\n`;
    sql += `INSERT OR IGNORE INTO users (id, email, plan, is_system, created_at, updated_at) VALUES ('anonymous', 'anonymous@dev.local', 'free', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);\n\n`;
    
    // Clean up existing sync records to allow clean INSERTs
    sql += `DELETE FROM journal_entry_tags WHERE entry_id LIKE 'diary-sync-%';\n`;
    sql += `DELETE FROM journal_entries WHERE id LIKE 'diary-sync-%';\n\n`;
    
    const targetUsers = ['f1e2n5g', 'anonymous'];
    
    for (const entry of entries) {
      const date = entry.date || entry.entry_date || new Date().toISOString().slice(0, 10);
      const content = entry.raw_content || entry.body || '';
      const moodVal = parseMood(entry.mood);
      const weatherVal = entry.weather || null;
      const createdAt = entry.created_at || new Date().toISOString();
      const updatedAt = entry.updated_at || new Date().toISOString();
      
      for (const userId of targetUsers) {
        const entryId = `diary-sync-${userId}-${entry.id}`;
        
        // Insert journal entry
        sql += `INSERT INTO journal_entries (id, user_id, date, content_md, mood, weather, created_at, updated_at) VALUES (
          ${escapeSql(entryId)},
          ${escapeSql(userId)},
          ${escapeSql(date)},
          ${escapeSql(content)},
          ${moodVal !== null ? moodVal : 'NULL'},
          ${escapeSql(weatherVal)},
          ${escapeSql(createdAt)},
          ${escapeSql(updatedAt)}
        );\n`;
        
        // Process tags
        if (entry.tags) {
          const tagList = String(entry.tags).split(',').map(t => t.trim()).filter(Boolean);
          for (const t of tagList) {
            const tagId = `tag-${userId}-${t}`;
            
            // Insert Tag
            sql += `INSERT OR IGNORE INTO tags (id, user_id, name, color) VALUES (
              ${escapeSql(tagId)},
              ${escapeSql(userId)},
              ${escapeSql(t)},
              NULL
            );\n`;
            
            // Link Tag
            sql += `INSERT INTO journal_entry_tags (user_id, entry_id, tag_id) VALUES (
              ${escapeSql(userId)},
              ${escapeSql(entryId)},
              ${escapeSql(tagId)}
            );\n`;
          }
        }
      }
    }
    
    // Re-enable Foreign Key checks
    sql += `\nPRAGMA foreign_keys = ON;\n`;
    
    fs.writeFileSync(sqlPath, sql, 'utf8');
    console.log(`Successfully generated ${sqlPath} with ${entries.length * targetUsers.length} entry insertions.`);
  } catch (error) {
    console.error('Failed to parse or generate SQL:', error);
  }
}

run();
