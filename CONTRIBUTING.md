# Contributing

## How this repository works

This repository is a read-only copy of the source repository of alfaview. Each release of the
package updates the copy.

## Report a bug

Open an issue with the form [Bug report](https://github.com/alfaview/n8n-nodes-alfaview/issues/new?template=1-bug.yml).

Report a vulnerability as [`SECURITY.md`](SECURITY.md) describes, not in a public issue.

## Propose a change

Open an issue with the form [Feature request](https://github.com/alfaview/n8n-nodes-alfaview/issues/new?template=2-feature.yml)
before you write a large change.

A pull request is welcome. A maintainer does not merge it on GitHub. When a maintainer accepts the
change, the maintainer applies it in the source repository, and a later release brings it to this
repository. The commit names you as a co-author only when you agree.

## Build and test

Run these commands in the folder that holds `package.json`. The commands need Node.js 22 or later
and npm. The workflows of this repository use Node.js 24. On Node.js 22, `npm ci` warns that
`isolated-vm`, a dependency of `n8n-workflow`, needs Node.js 24. `--ignore-scripts` skips its
native build, and no command loads it, so the commands pass all the same.

```sh
npm ci --ignore-scripts
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run lint` runs the linter of n8n for community nodes in its strict mode. Prettier checks the
format: `npx prettier --check credentials nodes scripts test`.

[`docs/operations.md`](docs/operations.md) comes from the node descriptions. After a change of a
field, an operation or an event, run `npm run docs:operations` to write the page again. `npm test`
fails while the page differs from the node descriptions.

The tests run the nodes with fakes of n8n and of the alfaview API. They send no request to the
alfaview API.
