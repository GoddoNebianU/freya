import { main } from './cli.ts';

main(process.argv).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
