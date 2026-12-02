// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The spec contract check of the request fake (requests.ts). It reads the alfaview API spec once
// per test file. The spec is a JSON import, because the n8n lint refuses `fs` and `process` in the
// tests.
import spec from '../../spec/openapi-v2.json';
import { createContractCheck } from '../shared/contract';

/** The check of one request against `spec/openapi-v2.json`. */
export const checkContract = createContractCheck(spec);
