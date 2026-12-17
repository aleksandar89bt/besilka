import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import ws from 'ws';
import { WORDS_DATABASE } from '../src/data/words';

dotenv.config({ path: '.env' });

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Supabase credentials missing in .env file!');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false },
  realtime: { transport: ws },
});

async function migrate() {
  console.log(`Starting migration of ${WORDS_DATABASE.length} words...`);

  const wordsToInsert = WORDS_DATABASE.map(w => ({
    id: w.id,
    word: w.word.toUpperCase(),
    category: w.category,
    description: w.description,
    length: w.word.length
  }));

  const { error } = await supabase
    .from('words')
    .upsert(wordsToInsert, { onConflict: 'id' });

  if (error) {
    console.error('Error migrating words:', error);
  } else {
    console.log('Migration successful!');
  }
}

migrate();
