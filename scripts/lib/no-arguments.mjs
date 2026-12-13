// The arguments of a script that takes none: `--help` prints the usage and exits 0, anything else exits 2 with it.
import { parseArgs } from "node:util";

export const acceptNoArguments = (usage) => {
  try {
    const { values } = parseArgs({ options: { help: { type: "boolean", short: "h" } } });
    if (values.help === true) {
      console.log(usage);
      process.exit(0);
    }
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n${usage}`);
    process.exit(2);
  }
};
