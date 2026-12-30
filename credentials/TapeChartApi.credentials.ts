import type {
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	IHttpRequestOptions,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

import { isSameOrigin, pmsBaseUrl } from '../nodes/TapeChart/shared/address';

export class TapeChartApi implements ICredentialType {
	name = 'tapeChartApi';

	displayName = 'Tape Chart API';

	icon: Icon = {
		light: 'file:../nodes/TapeChart/tapeChart.svg',
		dark: 'file:../nodes/TapeChart/tapeChart.dark.svg',
	};

	documentationUrl = 'https://github.com/Hotel-Assistant/n8n-nodes-tape-chart#connect-to-your-pms';

	properties: INodeProperties[] = [
		{
			displayName: 'PMS Address',
			name: 'baseUrl',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'https://pms.example.com',
			description: 'The address you open the PMS on. It must start with https://.',
		},
		{
			displayName: 'Connection Code',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'The code the PMS shows once when the connection is made. It starts with pmsk_.',
		},
	];

	/**
	 * A function rather than the declarative form, so the code leaves for the PMS and nowhere else:
	 * the HTTP Request node can use this credential with any URL, and redirects are never followed.
	 */
	authenticate = async (
		credentials: ICredentialDataDecryptedObject,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> => {
		const base = pmsBaseUrl(credentials.baseUrl);
		// `uri`, `followRedirect` and `followAllRedirects` are how older versions of the HTTP Request node say it
		const legacy = requestOptions as IHttpRequestOptions & { uri?: string };
		const address = requestOptions.url ?? legacy.uri ?? '';
		const target = /^https?:\/\//i.test(address)
			? address
			: `${(requestOptions.baseURL ?? base).replace(/\/+$/, '')}/${address.replace(/^\/+/, '')}`;
		if (!isSameOrigin(base, target)) {
			throw new Error(
				'This credential only works for the PMS address saved in it. The connection code was not sent',
			);
		}
		return {
			...requestOptions,
			...(legacy.uri === undefined ? {} : { followRedirect: false, followAllRedirects: false }),
			headers: {
				...requestOptions.headers,
				Authorization: `Bearer ${String(credentials.apiKey ?? '').trim()}`,
			},
			disableFollowRedirect: true,
		};
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL:
				'={{ $credentials.baseUrl.trim().replace(/\\/+$/, "").replace(/\\/api\\/v1$/, "") }}',
			url: '/api/v1/me',
			method: 'GET',
		},
	};
}
