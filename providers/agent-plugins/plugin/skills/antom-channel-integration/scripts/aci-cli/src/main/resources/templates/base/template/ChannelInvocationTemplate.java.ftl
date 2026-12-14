/* SPDX-License-Identifier: Apache-2.0 */
package [=packageName].template;

import com.alibaba.fastjson.JSONObject;
import com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteKey;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpRequest;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpResponse;
import com.alipay.iacqintegrationhub.channel.sdk.api.http.PlatformChannelHttpService;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.DisputeNotifyRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.UnifiedNotificationRequest;
import com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoSupport;
import [=packageName].extension.ChannelApiExtension;
import [=packageName].extension.ChannelMessageSecurity;
import [=packageName].extension.ChannelNotificationExtension;
import [=packageName].extension.ChannelRoutes;
import [=packageName].extension.ChannelTransport;
import [=packageName].extension.message.InboundChannelMessage;
import [=packageName].model.ChannelHttpResult;
import [=packageName].model.ChannelOperation;
import [=packageName].model.ChannelOutboundRequest;
import [=packageName].support.ChannelIntegrationException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Standard channel adapter workflow, with JSON/2xx defaults and narrow protocol extensions.
 * Protocol-driven changes use setRawBody for exact text/bodyless calls and acceptResponseStatus
 * for non-2xx business responses. Preserve validation/mapping order, security failure boundaries and
 * platform-owned HTTP routing; do not add platform business calls to the adapter pipeline.
 *
 * <p>Every outbound call follows this sequence:</p>
 * <ol>
 *   <li>Select the protocol implementation and its security and transport components.</li>
 *   <li>Validate standard fields already verified and decrypted by the platform.</li>
 *   <li>Prepare the selected platform route and capture same-call transparent information.</li>
 *   <li>Map path parameters and an optional JSONObject request body.</li>
 *   <li>Configure non-URL HTTP properties.</li>
 *   <li>Sign or encrypt the outbound payload as required by the channel.</li>
 *   <li>Invoke the channel through the shared platform HTTP service.</li>
 *   <li>Verify or decrypt the response and map it to a platform-standard response.</li>
 *   <li>Merge captured transparent information, keeping explicitly mapped response members.</li>
 * </ol>
 */
@Component
public class ChannelInvocationTemplate {

    /**
     * Channel security extension.
     */
    private final ChannelMessageSecurity defaultSecurity;

    /**
     * HTTP property extension that must not change the URL.
     */
    private final ChannelTransport defaultTransport;

    /**
     * Shared platform HTTP service.
     */
    private final PlatformChannelHttpService platformHttpService;

    public ChannelInvocationTemplate(
            @Qualifier("channelSecurityCustomization") ChannelMessageSecurity security,
            @Qualifier("channelTransportCustomization") ChannelTransport transport,
            PlatformChannelHttpService platformHttpService) {
        this.defaultSecurity = Objects.requireNonNull(security, "security");
        this.defaultTransport = Objects.requireNonNull(transport, "transport");
        this.platformHttpService = Objects.requireNonNull(platformHttpService, "platformHttpService");
    }

    /** Selects from the registered protocols and determines the HTTP mode from the prepared path. */
    public <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE execute(
            ChannelOperation operation,
            REQUEST request,
            List<ChannelApiExtension<REQUEST, RESPONSE>> implementations) {
        Objects.requireNonNull(request, "request");
        ChannelApiExtension<REQUEST, RESPONSE> extension = ChannelRoutes.select(
                implementations, ChannelApiExtension::getRouteKey, candidate -> candidate.matches(request));
        return execute(operation, request, extension, PathMode.AUTO);
    }

    /**
     * Executes the standard workflow using a platform-configured fixed URL.
     */
    public <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE executeFixedUrl(
            ChannelOperation operation,
            REQUEST request,
            ChannelApiExtension<REQUEST, RESPONSE> extension) {
        return execute(operation, request, extension, PathMode.FIXED);
    }

    /**
     * Executes the standard workflow using a platform-configured dynamic path template.
     */
    public <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE executeDynamicUrl(
            ChannelOperation operation,
            REQUEST request,
            ChannelApiExtension<REQUEST, RESPONSE> extension) {
        return execute(operation, request, extension, PathMode.DYNAMIC);
    }

    private <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE execute(
            ChannelOperation operation,
            REQUEST request,
            ChannelApiExtension<REQUEST, RESPONSE> extension,
            PathMode pathMode) {
        Objects.requireNonNull(request, "request");
        ChannelRouteKey routeKey = Objects.requireNonNull(extension.getRouteKey(), "routeKey");
        ChannelMessageSecurity security = Objects.requireNonNull(extension.security(defaultSecurity), "security");
        ChannelTransport transport = Objects.requireNonNull(extension.transport(defaultTransport), "transport");
        // Non-notification requests already passed platform verification and decryption.
        extension.validate(request);
        platformHttpService.prepareRoute(request, operation.getRouteOperation(), routeKey);
        boolean dynamic = pathMode == PathMode.DYNAMIC
                || (pathMode == PathMode.AUTO && hasPathPlaceholder(request.getPath()));
        String transparentInfo = TransparentInfoSupport.capture(request);
        JSONObject requestBody = extension.mapRequestBody(request);
        Map<String, String> urlParameters = dynamic ? extension.mapUrlParameters(request) : Collections.emptyMap();
        ChannelOutboundRequest outbound = new ChannelOutboundRequest(operation, routeKey, request, urlParameters, requestBody);
        transport.customize(outbound);
        security.protectRequestToChannel(outbound);
        HttpRequest httpRequest = toHttpRequest(outbound);
        HttpResponse httpResponse = dynamic
                ? platformHttpService.executeDynamicUrl(request, outbound.getPathParameters(), httpRequest)
                : platformHttpService.executeFixedUrl(request, httpRequest);
        ChannelHttpResult rawResponse = toChannelHttpResult(operation, httpResponse, extension);
        ChannelHttpResult plainResponse = unprotectChannelResponse(operation, routeKey, request, rawResponse, security);
        RESPONSE response = extension.mapResponse(request, plainResponse);
        TransparentInfoSupport.mergeInto(transparentInfo, response);
        return response;
    }

    private static boolean hasPathPlaceholder(String path) {
        // Also delegate malformed templates to the host's path validation.
        return path != null && (path.indexOf('{') >= 0 || path.indexOf('}') >= 0);
    }

    private enum PathMode {
        AUTO, FIXED, DYNAMIC
    }

    /** Selects from the registered notification protocols before verifying or mapping the notification. */
    public <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE executeNotification(
            ChannelOperation operation,
            REQUEST request,
            List<ChannelNotificationExtension<REQUEST, RESPONSE>> implementations) {
        Objects.requireNonNull(request, "request");
        ChannelNotificationExtension<REQUEST, RESPONSE> extension = ChannelRoutes.select(
                implementations, ChannelNotificationExtension::getRouteKey, candidate -> candidate.matches(request));
        return executeNotification(operation, request, extension);
    }

    /**
     * Processes a channel notification: verify/decrypt, validate, then map fields.
     *
     * <p>The NotificationService SDK contract only converts the standard notification object;
     * the host performs subsequent platform business calls. This template neither generates
     * a channel ACK nor sends a separate HTTP request for the notification. Validation failures
     * stop processing before field mapping.</p>
     */
    public <REQUEST extends BaseChannelRequest, RESPONSE> RESPONSE executeNotification(
            ChannelOperation operation,
            REQUEST request,
            ChannelNotificationExtension<REQUEST, RESPONSE> extension) {
        Objects.requireNonNull(request, "request");
        ChannelRouteKey routeKey = Objects.requireNonNull(extension.getRouteKey(), "routeKey");
        String plainBody = null;
        if (request instanceof UnifiedNotificationRequest) {
            plainBody = Objects.requireNonNull(((UnifiedNotificationRequest) request).getVerifiedBody(), "verifiedBody");
        } else if (request instanceof DisputeNotifyRequest) {
            plainBody = ((DisputeNotifyRequest) request).getVerifiedBody();
        }
        if (plainBody == null) {
            ChannelMessageSecurity security = Objects.requireNonNull(extension.security(defaultSecurity), "security");
            InboundChannelMessage message = new InboundChannelMessage(operation, routeKey, request, null,
                    request.getRequestHeaders(), request.getRawBody());
            plainBody = security.unprotectNotificationFromChannel(message);
        }
        extension.validate(request, plainBody);
        return extension.map(request, plainBody);
    }

    /**
     * Converts adapter outbound properties to an SDK request; the host supplies the final URL.
     */
    private HttpRequest toHttpRequest(ChannelOutboundRequest outbound) {
        return HttpRequest.builder()
                .method(outbound.getMethod())
                .headers(outbound.getHeaders())
                .body(outbound.getSerializedBody())
                .contentType(outbound.getContentType())
                .queryParams(outbound.getQueryParameters())
                .formParams(outbound.getFormParameters())
                .attributes(outbound.getAttributes())
                .build();
    }

    /**
     * Validates the platform HTTP result and converts it to the adapter's response model.
     */
    private ChannelHttpResult toChannelHttpResult(ChannelOperation operation, HttpResponse response,
                                                 ChannelApiExtension<?, ?> extension) {
        if (response == null) {
            throw new ChannelIntegrationException("Empty HTTP response for " + operation);
        }
        // An institution-defined error body still goes through verification/decryption before mapping.
        if (!extension.acceptResponseStatus(response.getStatusCode())) {
            throw new ChannelIntegrationException("Channel HTTP request failed: operation="
                    + operation + ", status=" + response.getStatusCode());
        }
        return new ChannelHttpResult(response.getStatusCode(), response.getHeaders(), response.getBody());
    }

    /**
     * Applies verification or decryption to the raw channel response while preserving its original body.
     */
    private ChannelHttpResult unprotectChannelResponse(ChannelOperation operation,
                                                       ChannelRouteKey routeKey,
                                                       BaseChannelRequest request,
                                                       ChannelHttpResult rawResponse,
                                                       ChannelMessageSecurity security) {
        InboundChannelMessage message = new InboundChannelMessage(operation, routeKey, request,
                rawResponse.getStatusCode(), rawResponse.getHeaders(), rawResponse.getRawBody());
        String plainBody = security.unprotectResponseFromChannel(message);
        return new ChannelHttpResult(rawResponse.getStatusCode(), rawResponse.getHeaders(),
                rawResponse.getRawBody(), plainBody);
    }

}
