import manifest from "@/public/work/shots.json";

/** The screenshots of the work section, as scripts/build_work_shots.py wrote them to public/work. */
export type ShotName = keyof typeof manifest;

/** One screenshot at every width it was saved in, ready for an <img> or a <source>. */
export type ShotFiles = {
  /** The largest file, for browsers that read no srcset. */
  src: string;
  srcSet: string;
  width: number;
  height: number;
};

const base = "/work/";

export function shotFiles(name: ShotName): ShotFiles {
  const { width, height, files } = manifest[name];
  return {
    src: base + files[files.length - 1].file,
    srcSet: files.map((each) => `${base}${each.file} ${each.width}w`).join(", "),
    width,
    height,
  };
}
