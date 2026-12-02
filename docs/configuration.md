# Configuration

The nodes sign in to alfaview with the n8n credential **Alfaview API**. This page lists the fields
of the credential, how it signs in, and the permissions that the alfaview user of the API key
needs.

## The fields of the credential

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| Company ID | text | none | The ID of your alfaview company. It comes with the API key. |
| Client ID | text | none | The alias of the API key, also called client ID. |
| API Key | text, hidden in the editor | none | The API key. Create it for a dedicated alfaview user ([The alfaview user and its permissions](#the-alfaview-user-and-its-permissions)). |
| Personal data | Include or Leave out | Include | Include gives your workflows every value. Leave out empties names, email addresses and other personal values ([The option Personal data](#the-option-personal-data)). |

The alfaview help shows
[how to get your API credentials](https://support.alfaview.com/en/for-it-administration/advanced-configurations/generate-api-credentials/).

## How the credential signs in

n8n signs in to alfaview for you and stays signed in. Every workflow that uses the credential
shares the access.

- n8n sends Company ID, Client ID and API Key to `POST /v2/auth/api-key` and gets an access token.
  n8n stores the token in the credential.
- The token lives about 12 hours, and n8n renews the access on its own. After an answer with the
  status 401, n8n signs in again once and sends the request again.
- The token goes in the `Authorization` header without a `Bearer` prefix.
- Requests go only to the alfaview API (`https://apis.alfaview.com`). No request follows a
  redirect.

## The credential test

When you select **Save** in the editor of the credential, n8n tests it. The test signs in with the
three values and reads the alfaview user of the API key (`GET /v2/users/me`). If the test fails,
check Company ID, Client ID and API Key
([The credential test fails](troubleshooting.md#the-credential-test-fails)).

The test does not check the permissions of the user. To check them, try a node that reads data and
changes nothing:

1. Add the node **alfaview** with Room > Get Many.
2. In Filters, set Room Name to the name of a room that the alfaview user can see. Then run the
   node.

   You see the room, with its ID.

## A change of the values

After you change Company ID, Client ID or API Key, select **Save** in the editor. Then wait until
the test of the credential passes. The test signs in again with the new values. Until then, n8n
keeps the old access for up to 12 hours, and requests act in the old company.

An edit through the n8n public API runs no test. Save such a credential once in the editor.

## Allowed HTTP Request Domains

Keep the credential with alfaview. In the settings of the credential, set Allowed HTTP Request
Domains to the alfaview host, `apis.alfaview.com`. A user can also choose this credential in the
HTTP Request node, and the setting keeps its access at alfaview.

## The option Personal data

The property is `personalData`, with the values `include` (Include, the default) and `omit`
(Leave out). A credential without a value of the property is Include.

A value that the property does not offer stops every operation, event and list before any
request. An example is an expression that gives another text. The message is
`Personal data must be include or omit, or empty for include.`

[Personal data](data-protection.md#personal-data) says what Leave out empties and what stays.

## The alfaview user and its permissions

Create the API key for a dedicated alfaview user, not for a person. Give this user the user
permissions **Room Admin** and **List Rooms**. Then it can manage the guest links of every room,
except in a meeting room: there, only the creator of the meeting sees, creates and deletes its
guest links. Guest Link > Delete Expired refuses a meeting room.

Some operations need more permissions:

| Operations | Permission of the alfaview user |
| --- | --- |
| Participant > Get Many, New Participant in Waiting Room, New Participant in Room | The room permission Join in each room that they read, and Room Admin or the room permission Admin there |
| Guest Link > Get Many, Group Link > Get Many, New Guest Link, New Group Link and New Attendance Report without a Room | The user permissions List Rooms and Room Admin |
| Company > Get Statistics | The user permission Manage Company. Such a key can also manage users and rooms. Use a second credential, and keep it in an n8n project that only admins use. Choose it in this operation only. |

Meetings belong to the alfaview user of the API key. Meeting > Get Many and the event New Meeting
give only the meetings of this user.

## Related pages

- [Data protection](data-protection.md): what the nodes send and get, and the option Personal data.
- [Operations and trigger events](operations.md): the fields of each operation and each event.
- [Troubleshooting](troubleshooting.md): the messages of the credential and the nodes.
