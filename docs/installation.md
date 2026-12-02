# Install the package

These steps are for self-hosted n8n. Install the alfaview nodes in the n8n editor or by hand.

## Before you start

- An n8n server that you host yourself, with n8n 2.16 or later. n8n Cloud does not offer community
  nodes that n8n did not verify, and n8n did not verify this package.
- The role owner or admin on that server. Only these roles install community nodes.
- For an install by hand: a shell on the n8n host, or in the container of n8n.

## Install in the n8n editor

1. In n8n, go to **Settings** > **Community Nodes** and select **Install**.
2. Enter `@alfaview-integrations/n8n-nodes-alfaview`.
3. Select the checkbox about the risks of unverified code, then select **Install**.

   n8n installs the package and shows it in the list of **Community Nodes**.

## Install by hand

1. In Docker, open a shell in the container first, for example with `docker exec -it n8n sh`.
   There, `~/.n8n` is `/home/node/.n8n`. Keep this folder on a volume, or the package is gone
   when you create the container again.
2. Install the package in the nodes folder of n8n:

   ```sh
   mkdir -p ~/.n8n/nodes
   cd ~/.n8n/nodes
   npm install --omit=peer --ignore-scripts @alfaview-integrations/n8n-nodes-alfaview
   ```

3. Restart n8n.

### Why the install needs two flags

n8n comes with `n8n-workflow`, and the install must not add a copy of its own.

- Without `--omit=peer`, npm installs the peer dependency `n8n-workflow` from its `latest` tag
  next to the package. The nodes then load that copy, not the copy of n8n.
- That copy also brings `isolated-vm`, whose install script runs a native build. The flag
  `--ignore-scripts` skips it.
- The package has no runtime dependencies. With both flags, the install adds the package and
  nothing else.

The Community Nodes installer of n8n also drops the peer dependencies before its install, and it
runs no install scripts. Use both flags for every install in this folder.

## Update the package

n8n has no staged rollout. Every workflow of the server uses the new version as soon as you
install it. Read the [changelog](../CHANGELOG.md) before you update.

- In the n8n editor: go to **Settings** > **Community Nodes**. When npm has a newer version, n8n
  shows **Update** on the package. Select it.
- By hand: install the newest version with the same two flags, then restart n8n.

  ```sh
  cd ~/.n8n/nodes
  npm install --omit=peer --ignore-scripts @alfaview-integrations/n8n-nodes-alfaview@latest
  ```

## Check the result

Open a workflow and add a node. Search for alfaview. n8n shows the operations of the node
**alfaview** and the events of the node **alfaview Trigger**.

## Next steps

- [Configuration](configuration.md): the credential, its fields and the permissions of the alfaview
  user.
- [Operations and trigger events](operations.md): each operation and each event, with its fields.
- [Troubleshooting](troubleshooting.md): the messages of the nodes and what to do.
