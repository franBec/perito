@claims @flow:form-fill
Feature: Claim form fill and provenance

  Scenario: Advisor completes the pre-filled claim form and the PDF is ready
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I approve the client email
    And I simulate the client reply
    Then I eventually see the claim state "Coverage checked"
    And I eventually see the claim form status "Needs input"
    And I see the claim form field "Policy number" from "Extracted fact"
    And I see the claim form field "NIF" from "Client record"
    And I see the claim form field "Franquia" from "Policy record"
    And I see the claim form needs advisor input for "Event date and time"
    And I see the claim form needs advisor input for "Event place"
    When I fill the claim form field "Event date and time" with "2026-01-12 14:30"
    And I fill the claim form field "Event place" with "Avenida da Liberdade, Lisboa"
    And I save the claim form inputs
    Then I eventually see the claim state "Form filled"
    And I eventually see the claim form status "Filled"
    And I see the claim form field "Event place" from "Advisor input"
    And I see the claim form field "Event place" as "Avenida da Liberdade, Lisboa"
    And I download the claim form PDF
