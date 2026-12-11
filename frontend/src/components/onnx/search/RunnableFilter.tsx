/** Whether the page starts with only the models this app can run. Unit 14 turns it on. */
export const RUNNABLE_DEFAULT = false;

/** The "runnable" filter (runnable=true, modelcatalog/runnable.go). Unit 14 draws it. */
export const RunnableFilter = (_: { checked: boolean; onChange: (checked: boolean) => void }) => null;
