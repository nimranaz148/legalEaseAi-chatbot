-- Restore the documented default access for built-in roles without changing
-- custom roles or user-to-role assignments.
INSERT INTO public.role_permissions (
    role_id,
    resource,
    can_view,
    can_insert,
    can_edit,
    can_delete,
    updated_at
)
SELECT
    roles.id,
    defaults.resource,
    defaults.can_view,
    defaults.can_insert,
    defaults.can_edit,
    defaults.can_delete,
    NOW()
FROM public.roles
CROSS JOIN (
    VALUES
        ('user_detail', TRUE, TRUE, TRUE, TRUE),
        ('knowledge_base', TRUE, FALSE, FALSE, FALSE),
        ('role_management', FALSE, FALSE, FALSE, FALSE),
        ('permission_matrix', FALSE, FALSE, FALSE, FALSE)
) AS defaults(resource, can_view, can_insert, can_edit, can_delete)
WHERE roles.name = 'user'
ON CONFLICT (role_id, resource) DO UPDATE
SET can_view = EXCLUDED.can_view,
    can_insert = EXCLUDED.can_insert,
    can_edit = EXCLUDED.can_edit,
    can_delete = EXCLUDED.can_delete,
    updated_at = NOW();
