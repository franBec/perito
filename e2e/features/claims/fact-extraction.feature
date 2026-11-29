@claims @flow:fact-extraction
Feature: Claim fact extraction

  Scenario: Advisor loads the demo packet and reads cited facts
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I see "Extracted facts"
    And I eventually see "Policy number"
    And I see "AP-2024-88421"
    And I see "Marta Silva"
    And I see "AA-12-BB"
    When I open the first fact citation
    Then I see the citation quote "Número de apólice: AP-2024-88421"
    When I open the first fact source
    Then I see "Page 1"
    And I see "Número de apólice: AP-2024-88421"
    When I go back to the claim
    When I reload the page
    Then I see "AP-2024-88421"
