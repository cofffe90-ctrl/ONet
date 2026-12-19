-- ONet: public profiles
-- Run once in Supabase SQL Editor.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS "ONet authenticated users can view public profiles"
  ON public.profiles;

CREATE POLICY "ONet authenticated users can view public profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (is_public = true);
