/** Marks text kept in a data list (labels, options); it's translated where shown with `tr(label)`. Returns it unchanged. */
export const msg = <T extends string>(text: T): T => text;
