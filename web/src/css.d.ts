import "react";

declare module "react" {
  /** Lets a component hand its own values to the stylesheet. */
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
