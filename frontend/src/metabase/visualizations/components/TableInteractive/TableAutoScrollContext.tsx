import type { ReactNode } from "react";
import { createContext, useContext } from "react";

interface TableAutoScrollContextValue {
  isActive: boolean;
  registerScrollContainer?: (container: HTMLDivElement | null) => void;
}

const TableAutoScrollContext = createContext<TableAutoScrollContextValue>({
  isActive: false,
});

interface TableAutoScrollProviderProps extends TableAutoScrollContextValue {
  children: ReactNode;
}

export function TableAutoScrollProvider({
  children,
  isActive,
  registerScrollContainer,
}: TableAutoScrollProviderProps) {
  return (
    <TableAutoScrollContext.Provider
      value={{ isActive, registerScrollContainer }}
    >
      {children}
    </TableAutoScrollContext.Provider>
  );
}

export const useTableAutoScrollContext = () =>
  useContext(TableAutoScrollContext);
