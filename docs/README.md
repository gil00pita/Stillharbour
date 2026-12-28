# Stillharbour documentation

These pages describe the implemented application and the rules for working on it.
The default build is a development product with original-file execution gates
closed; implemented experimental code is not an enabled production capability.

## Use the application

| Document                                          | Purpose                                                              |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| [User guide](USER_GUIDE.md)                       | Browsing, annotations, albums, maps, inspections and troubleshooting |
| [Build capabilities](CODEX_SPEC.md)               | What the default build provides and what remains disabled            |
| [Format support](FORMAT_SUPPORT.md)               | Decoder, viewer and platform limits                                  |
| [Release status](RELEASE_STATUS.md)               | Distribution limits and outstanding acceptance gates                 |
| [Preservation contract](PRESERVATION_CONTRACT.md) | Binding source-file and recovery rules                               |

See [Import sources](IMPORT_SOURCES.md) for folder, camera, server and web workflows.

## Work on the application

The [Backup & Sync plan](MOBILE_BACKUP_PLAN.md) tracks desktop integration,
mobile backup experiments and the next safe restart point.

| Document                                                     | Purpose                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| [Development](DEVELOPMENT.md)                                | Setup, commands, focused validation and native test isolation   |
| [Project skills](SKILLS.md)                                  | Recommended skills for common Stillharbour tasks                |
| [Architecture](ARCHITECTURE.md)                              | Runtime boundaries, catalog ownership and experimental features |
| [TypeScript and Chakra conventions](TYPESCRIPT_STRUCTURE.md) | Component layout, styling and form contracts                    |
| [Dependency inventory](DEPENDENCIES.md)                      | Pins, helper manifests, notices and advisory checks             |
| [Verification](ACCEPTANCE_TESTS.md)                          | Implemented behavior and the tests that exercise it             |
| [Decisions](DECISIONS.md)                                    | Current architecture choices and preserved rationale            |
| [Vocabulary](CONTEXT.md)                                     | Library, preview and reconciliation terminology                 |
| [Product identity](PRODUCT_IDENTITY.md)                      | Name, logo and persisted-identity rules                         |
| [Implementation log](IMPLEMENTATION_LOG.md)                  | Changes recorded after the documentation cleanup                |

## Interface references

The [Activity plan](ACTIVITY_PLAN.md) covers inline progress, recent history
and the checks for replacing the Jobs page.

The [product summary](../PRODUCT.md) describes the workspace and its users.
The [design guide](../DESIGN.md) maps theme tokens to desktop layouts,
controls and interaction states. Refresh its [live panel data](../.impeccable/design.json)
alongside the guide when shared styles change. Check both against the
[theme](../src/theme) and the component recipes.

## Historical material

The [changelog archive](changelog/README.md) holds previous plans, prompts,
milestone tasks, specifications, architecture records and dated test reports.
Those pages preserve their original claims and limitations; they are not current
setup instructions, newly passing evidence or permission to enable a feature.
Archiving a requirement does not satisfy or waive a preservation or release gate.
