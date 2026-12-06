

export function organizationHref(path: string, organizationId?: number) {
    if (!organizationId)
        return path;
    const url = new URL(path, window.location.origin);
    url.searchParams.set("organization_id", String(organizationId));
    return `${url.pathname}${url.search}${url.hash}`;
}
