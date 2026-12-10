/* SPDX-License-Identifier: Apache-2.0 */
package com.antom.aci.cli;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Explicit generation inputs; no credentials or executable hooks are accepted. */
public final class AdapterSpec {
    /** Configuration format version, distinct from the SDK and template versions. */
    public int schemaVersion = 1;
    /** Maven group of the external developer. */
    public String groupId;
    /** Generated Maven artifact and default project directory name. */
    public String artifactId;
    /** External adapter release version. */
    public String version = "1.0.0-SNAPSHOT";
    /** Unique Java root package scanned only by the owning channel module. */
    public String packageName;
    /** Platform-registered channel identifier, not a domain or institution merchant. */
    public String channelCode;
    /** Exact platform SDK version supported by this template. */
    public String sdkVersion = "1.5.5";
    /** Local authorized SDK path, relative to the input configuration file. */
    public String sdkJar;
    /** Local standalone consumer POM, with resolved dependency versions and no platform parent. */
    public String sdkPom;
    /** Payment scope: card, non-card or mixed. */
    public String paymentType;
    /** none, one or two; two requires authenticateAuthorize. */
    public String threeDS = "none";
    /** Selected SDK method names; optional methods are omitted rather than returning null. */
    public List<String> spi = new ArrayList<>();
    /** Transaction events that share the institution webhook. */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public List<String> unifiedNotifications = new ArrayList<>();
    /** Simple generation choices; selected features produce demonstration hooks, not a protocol implementation. */
    public SecurityFeatures securityFeatures;
    /** Advanced or normalized contract: SPI method -> message direction -> ordered security steps. */
    public Map<String, Map<String, List<SecurityStep>>> security = new LinkedHashMap<>();
    /** Optional scalar field mappings for the default protocol of each selected SPI. */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public Map<String, SpiFieldMappings> fieldMappings = new LinkedHashMap<>();

    public static final class SpiFieldMappings {
        /** AIS request to institution JSON. Notification SPIs leave this empty. */
        public List<FieldMapping> request = new ArrayList<>();
        /** Institution JSON to AIS response or the standard notification object. */
        public List<FieldMapping> response = new ArrayList<>();
    }

    public static final class FieldMapping {
        public String aisField;
        public String institutionField;
        /** Institution JSON scalar type. */
        public String type;
        public Boolean required;
    }

    /** Both choices are required when this compact input is supplied; no algorithm or key is inferred. */
    public static final class SecurityFeatures {
        /** Generate signing hooks for requests and verification hooks for responses/notifications. */
        public Boolean signature;
        /** Generate encryption hooks for requests and decryption hooks for responses/notifications. */
        public Boolean encryption;
    }

    /** One protocol step, in wire-protocol order; rule is a documentation reference. */
    public static final class SecurityStep {
        /** sign/encrypt for outbound messages, verify/decrypt for incoming messages. */
        public String operation;
        /** none, platform calculation, adapter custom calculation, or an unfinished platform demonstration. */
        public String implementation;
        /** Platform signing or encryption enum name, depending on operation. */
        public String algorithm;
        /** Storage algorithm used by queryKey in adapter calculation mode only. */
        public String keyAlgorithm;
        /** Exact registered material type for adapter lookup. Null lets the host infer it. */
        public String keyType;
        /** Non-secret reference to the confirmed protocol rule or no-operation rationale. */
        public String rule;
        /** SYMMETRIC or ASYMMETRIC for platform encryption/decryption only. */
        public String cipherType;
        /** Static mode, padding and optional tag length; dynamic nonces stay in protocol hooks. */
        public Map<String, Object> parameters = new LinkedHashMap<>();
    }
}
