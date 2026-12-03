# alfaview nodes for n8n

n8n nodes for alfaview: rooms, meetings, personal guest links and attendance reports.

`@alfaview-integrations/n8n-nodes-alfaview`

[![npm](https://img.shields.io/npm/v/@alfaview-integrations/n8n-nodes-alfaview)](https://www.npmjs.com/package/@alfaview-integrations/n8n-nodes-alfaview) [![License](https://img.shields.io/npm/l/@alfaview-integrations/n8n-nodes-alfaview)](LICENSE)

## What it does

The package is for the people who prepare appointments and webinars in
[alfaview](https://alfaview.com) with n8n workflows, and for the administrators of the company. It
has one credential and two nodes: **alfaview**, an action node with 41 operations on 14 resources,
and **alfaview Trigger**, a polling trigger with 9 events. Your workflows can do these jobs:

- Rooms and guests: create, change and delete rooms, breakout rooms, personal guest links and
  group links, and see who waits in a room.
- Meetings: schedule, change and cancel meetings, also recurring meetings.
- Reports: who attended an appointment or a webinar, and the statistics of the company.
- Administration: the settings and passcodes of rooms, the room permissions, and the users.
- Events: start a workflow for a new room, link, meeting, user, participant, attendee or
  attendance report.

alfaview has no webhooks for customers, so the alfaview Trigger polls. An event starts a workflow
at the next poll, not at the moment when it occurs.

## Requirements

- An [n8n server that you host yourself](https://docs.n8n.io/hosting/), with n8n 2.16 or later,
  and the role owner or admin on it.
  Only these roles install [community nodes](https://docs.n8n.io/integrations/community-nodes/).
  n8n Cloud offers only the community nodes that n8n verified, and n8n did not verify this package.
- An alfaview user with the company ID, the client ID and the API key of the alfaview API
  ([how to get your API credentials](https://support.alfaview.com/en/for-it-administration/advanced-configurations/generate-api-credentials/)).
  Create the API key for a dedicated user, not for a person. The user needs the user permissions
  Room Admin and List Rooms
  ([The alfaview user and its permissions](docs/configuration.md#the-alfaview-user-and-its-permissions)).

## Quick start

Install the package in the n8n editor. Then add the credential, and run one node that reads a room.

1. In n8n, go to **Settings** > **Community Nodes** and select **Install**.
2. Enter `@alfaview-integrations/n8n-nodes-alfaview`. Select the checkbox about the risks of
   unverified code, then select **Install**. n8n shows the package in the list of
   **Community Nodes**.
3. Open a workflow and add the node **alfaview** with Room > Get Many.
4. Create a credential **Alfaview API** with Company ID, Client ID and API Key
   ([how to get them](https://support.alfaview.com/en/for-it-administration/advanced-configurations/generate-api-credentials/)).
   Select **Save**. n8n tests the credential: it signs in and reads the alfaview user of the API
   key.
5. In Filters, set Room Name to the name of a room that the alfaview user can see. Then run the
   node.

You see the room as an item, with its `id` and its `displayName`. Your credential works.

[Build common workflows](docs/examples.md) gives the next steps, such as one guest link for each
registrant of a webinar.

## Install in n8n

The quick start installs the package in the n8n editor. To install it by hand, run these commands
in a shell on the n8n host, or in the container of n8n. Then restart n8n.

```sh
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install --omit=peer --ignore-scripts @alfaview-integrations/n8n-nodes-alfaview
```

Use both flags for every install in this folder. They keep a second copy of `n8n-workflow`, and
its native build, out of the folder. n8n has no staged rollout: a new version applies to every
workflow of the server at once. [Install the package](docs/installation.md) explains the flags and
the update.

## Credentials

The credential **Alfaview API** signs in with the API key of a dedicated alfaview user.

1. Create a credential **Alfaview API** with these values
   ([how to get them](https://support.alfaview.com/en/for-it-administration/advanced-configurations/generate-api-credentials/)):

   | Field | Value |
   | --- | --- |
   | Company ID | The alfaview company ID |
   | Client ID | The alias of the API key |
   | API Key | The API key |
   | Personal data | Include, the default, or Leave out ([Personal data](#personal-data)) |

2. Select **Save**. n8n tests the credential: it signs in and reads the alfaview user of the API
   key.

n8n signs in to alfaview for you and stays signed in. It renews the access on its own, about every
12 hours. Every workflow that uses the credential shares the access. After you change Company ID,
Client ID or API Key, select **Save** in the editor, and wait until the test of the credential
passes ([A change of the values](docs/configuration.md#a-change-of-the-values)).

## Operations

The node **alfaview** has these resources, each with its operations:

- Rooms: Room, Breakout Room, Room Feature, Language Setting, File Sharing and Passcode.
- Links and meetings: Guest Link, Group Link and Meeting.
- Reports: Attendance, Participant and Company.
- Access: Room Permission and User.

The node **alfaview Trigger** starts a workflow for events such as New Guest Link, New Participant
in Waiting Room and New Attendance Report. When you turn on a workflow for the first time, its
first poll records the items that exist and starts nothing.

[Operations and trigger events](docs/operations.md) lists each operation and each event with its
fields, and the outputs and the errors of the nodes.

## Configuration

These settings change what the nodes do:

| Setting | Where | Default | Description |
| --- | --- | --- | --- |
| Personal data | The credential | Include | Leave out empties names, email addresses and other personal values in the outputs. |
| Timezone | The settings of the workflow | The time zone of the n8n server (`GENERIC_TIMEZONE`) | The time zone of a date without an offset, and of the Local outputs. |
| Time Zone | Meeting > Create and Update, Guest Link > Create, Find or Create and Update | The time zone of the workflow | The time zone of the dates of that step. |
| Poll Times | Each event of the alfaview Trigger | Every minute | When the trigger polls alfaview. |

In the settings of the credential, set Allowed HTTP Request Domains to `apis.alfaview.com`. Then
the HTTP Request node can use the credential only at alfaview.

[Configuration](docs/configuration.md) describes the credential, its test and the permissions of
the alfaview user. [Dates and time zones](docs/dates-and-time-zones.md) describes the time zones.

## Data protection

The nodes run on your n8n server.
Requests go only to the alfaview API (`https://apis.alfaview.com`).
No request follows a redirect, and n8n keeps the access token in the credential.

- The outputs hold personal data, such as the names and email addresses of guests, and
  credentials, such as join URLs and the passcodes of rooms.
- The next nodes of the workflow decide where the outputs go. The settings of n8n decide which
  executions n8n saves, with the input and the output of each node.
- The triggers keep the IDs that they saw, with their times, in the static data of the workflow.
  They keep no names and no email addresses.

[Data protection](docs/data-protection.md) describes the data flow and the protections. Report a
vulnerability as [`SECURITY.md`](SECURITY.md) describes.

### Personal data

The credential has the option **Personal data**: Include, the default, or Leave out. With Leave
out, your workflows get empty values in place of names, email addresses, meeting titles, agendas,
waiting room welcome notes and origins, and of the titles, cities and initials of users. The name
of a meeting room is empty too. Every key of an item stays. IDs, times, counts, the names of other
rooms and join URLs stay, and an ID still leads to a person
([Personal data](docs/data-protection.md#personal-data)).

## Documentation

- [Install the package](docs/installation.md): the install in the n8n editor and by hand.
- [Configuration](docs/configuration.md): the credential and the permissions of the alfaview user.
- [Operations and trigger events](docs/operations.md): each operation and event with its fields.
- [Build common workflows](docs/examples.md): workflows for webinars, waiting rooms, cleanups and
  statistics.
- [Dates and time zones](docs/dates-and-time-zones.md): the date forms and the time zones.
- [Data protection](docs/data-protection.md): the data flow and the option Personal data.
- [Limits](docs/limits.md): the limits of the nodes, of the triggers and of the alfaview API.
- [Troubleshooting](docs/troubleshooting.md): the messages of the nodes and their fixes.

## Support

- Bugs: [the issues on GitHub](https://github.com/alfaview/n8n-nodes-alfaview/issues).
- Security: [`SECURITY.md`](SECURITY.md).
- Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Changes: [`CHANGELOG.md`](CHANGELOG.md).

## Usage and licensing

The package is open source under the MIT License ([`LICENSE`](LICENSE)).

The copyright of the package belongs to alfaview Video Conferencing Systems GmbH & Co. KG.

The MIT License does not cover the alfaview name, the alfaview logo or other brand assets of
alfaview, and the package grants no trademark rights ([`TRADEMARKS.md`](TRADEMARKS.md)).

The package connects to the alfaview service. Usage and licensing of the alfaview service by
alfaview GmbH, Kriegsstr. 100, 76133 Karlsruhe. Registered with the Amtsgericht Mannheim,
HRB 730903. Registered office: Karlsruhe. VAT ID DE318911962.

The [Terms and Conditions](https://alfaview.com/en/terms/) and the
[Privacy Policy](https://alfaview.com/en/privacy/) of alfaview are on alfaview.com.
