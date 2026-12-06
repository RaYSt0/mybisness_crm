import { Sparkles } from "lucide-react";
import { WorkspaceLink } from "../../../features/workspace-navigation/ui/WorkspaceLink";

export function Brand() { return <WorkspaceLink className="brand" to="/"><span className="brand-mark"><Sparkles size={18}/></span><span>flowbiz</span></WorkspaceLink>; }
