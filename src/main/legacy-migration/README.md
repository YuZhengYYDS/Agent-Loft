# Legacy migrations (1.8.0)

Code that moves data written by Agent Loft 1.7.x and earlier (as Orca) to the 1.8.0 names: profile
files, `~/.orca` folders, locks, localStorage keys, database columns and values, settings keys,
browser partitions, plugin frame storage and entries in other programs' configs.

- Read the old names from `src/shared/legacy/orca-persisted-names.ts`; never write them inline.
- The Orca → Loft rename script (`config/scripts/rename/orca-to-loft.mjs`) skips this folder, so old
  names here stay as they are.
