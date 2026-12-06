import type { ComponentProps } from "react";
import { Link as RouterLink } from "react-router";
import { useWorkspace } from "../../../entities/workspace/model/workspace-context";
import { organizationHref } from "../lib/organizationHref";

export function WorkspaceLink({ to, ...props }: ComponentProps<typeof RouterLink>) {
    const { setup } = useWorkspace();
    const destination = typeof to === "string" ? organizationHref(to, setup?.organizationId) : to;
    return <RouterLink to={destination} {...props}/>;
}
