import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://pouopfsxlluarkppyoog.supabase.co';

const supabaseKey = 'sb_publishable_U3UK7evnDBA0qdEUrdxUVQ_Qi9hJf5M';

export const supabase = createClient(supabaseUrl, supabaseKey);
