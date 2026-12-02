# Security policy

## Report a vulnerability

Send each report of a vulnerability by email to
[security@alfaview.com](mailto:security@alfaview.com).

Do not report a vulnerability in public, such as in an issue, a pull request, a forum or a review.
Other people can read these at once.

## What a report holds

- The version of the package and the version of n8n.
- The part of the package with the problem: the credential, an operation of the alfaview node or
  an event of the alfaview Trigger.
- The steps that show the problem, with the result that you get.
- The effect of the problem, such as data that a user of n8n can read or change but must not
  reach.

Do not send a real API key, an access token or personal data. Where the steps need such a value,
write a placeholder.

## What happens next

A fix of a vulnerability comes in a new version of the package. [`CHANGELOG.md`](CHANGELOG.md)
names the changes of each version.

## Verify a release

n8n installs the package in its nodes folder, not in a project of yours. To check the newest
version, install it in an empty folder with the flags of the install, and run
`npm audit signatures` there:

```sh
mkdir alfaview-n8n-check
cd alfaview-n8n-check
npm init -y
npm install --omit=peer --ignore-scripts @alfaview-integrations/n8n-nodes-alfaview
npm audit signatures
```

The command checks the signature of each installed package. For this package, it also checks the
provenance: the source repository and the workflow that built the version.
